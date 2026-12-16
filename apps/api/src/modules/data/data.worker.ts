import { randomUUID } from 'node:crypto';
import { createWriteStream, type WriteStream } from 'node:fs';
import { mkdir, rm, stat, truncate } from 'node:fs/promises';
import type { Job } from 'bullmq';
import { csvLine, CSV_BOM } from '../../lib/csv.js';
import { AppError } from '../../lib/errors.js';
import { type Prisma, prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { DataRowError, getDataEntity } from '../../lib/registries.js';
import { emitTo, rooms } from '../../lib/socket.js';
import { workDir } from '../../lib/storage.js';
import { CsvFileError, readCsv } from './csv/parse.js';
import {
  claimDataJob,
  dataAbsPath,
  dataConfig,
  dataExpiry,
  dataJobFinished,
  dataRelPath,
  failDataJob,
  jobActor,
  logDataError,
} from './data.service.js';

/** `data` navbati (7.12): `data:import` (VALIDATE / APPLY) va `data:export`. */

const LEASE_MS = 60_000;

/**
 * Ish ijarasi (Redis): bitta ishni bir vaqtda faqat bitta worker bajaradi. Band bo'lsa (BullMQ
 * «stalled» ishni qayta bergan, eski worker o'lgan) ijara tugashini kutadi va davom ettiradi.
 */
async function withLease<T>(
  id: string,
  fn: (renew: () => Promise<void>) => Promise<T>,
): Promise<T | null> {
  const key = `lock:datajob:${id}`;
  const token = randomUUID();
  const until = Date.now() + LEASE_MS + 5000;
  while ((await redis.set(key, token, 'PX', LEASE_MS, 'NX')) !== 'OK') {
    if (Date.now() > until) return null;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const renew = async () => {
    await redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end",
      1,
      key,
      token,
      String(LEASE_MS),
    );
  };
  try {
    return await fn(renew);
  } finally {
    await redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      1,
      key,
      token,
    );
  }
}

const ERRORS_HEADER = ['row', 'field', 'code', 'message', 'original'];

/** Xato kodlarining o'zbekcha izohi (`errors.csv` `message` ustuni, 7.9.6). */
const MESSAGES: Record<string, string> = {
  IMPORT_ROW_REQUIRED_MISSING: "Majburiy ustun bo'sh",
  IMPORT_ROW_TOO_LONG: 'Katak juda uzun',
  IMPORT_ROW_UNKNOWN: "Noma'lum xato",
  IMPORT_ROW_PHONE_INVALID: "Telefon noto'g'ri",
  IMPORT_ROW_REGION_UNKNOWN: "Viloyat ro'yxatda yo'q",
  IMPORT_ROW_OWNER_INVALID: "Mas'ul topilmadi yoki segmentga mos emas",
  IMPORT_ROW_NAME_INVALID: "Ism noto'g'ri",
  IMPORT_ROW_SOURCE_UNKNOWN: "Manba ro'yxatda yo'q",
};

function writeAsync(s: WriteStream, data: string): Promise<void> {
  return new Promise((resolve, reject) => {
    s.write(data, (err) => (err ? reject(err) : resolve()));
  });
}

function endAsync(s: WriteStream): Promise<void> {
  return new Promise((resolve) => s.end(() => resolve()));
}

export async function runImportJob(id: string, phase: 'VALIDATE' | 'APPLY'): Promise<unknown> {
  return withLease(id, async (renew) => {
    const job = await claimDataJob(id, phase);
    if (!job) return { skipped: true };
    const h = getDataEntity(job.entity);
    if (!h || !job.sourceFile) {
      await failDataJob(id, 'DATA_ENTITY_UNKNOWN');
      return null;
    }
    const actor = await jobActor(job);
    // Ruxsat ish bajarilayotganda qayta tekshiriladi (so'rovdan keyin xodim bloklangan bo'lishi mumkin).
    if (!actor.permissions.has(h.importPermission)) {
      await failDataJob(id, 'FORBIDDEN');
      return null;
    }
    const dryRun = phase === 'VALIDATE';
    const opts = h.optionsSchema.parse(job.options ?? {});
    const errorsRel = dataRelPath('exports', `${id}.errors.csv`);
    const errorsPath = dataAbsPath(errorsRel);
    await mkdir(workDir('exports'), { recursive: true });
    // Davom ettirish: xatolar fayli oxirgi nazorat nuqtasigacha qisqartiriladi.
    const w = (job.warnings ?? {}) as Record<string, unknown>;
    let errorsBytes = job.processed > 0 && typeof w._errorsBytes === 'number' ? w._errorsBytes : 0;
    let errorRows = job.processed > 0 && typeof w._errorRows === 'number' ? w._errorRows : 0;
    if (errorsBytes > 0) await truncate(errorsPath, errorsBytes).catch(() => (errorsBytes = 0));
    if (errorsBytes === 0) {
      await rm(errorsPath, { force: true });
      errorRows = 0;
    }
    const errOut = createWriteStream(errorsPath, { flags: 'a', mode: 0o600 });
    if (errorsBytes === 0) await writeAsync(errOut, CSV_BOM + csvLine(ERRORS_HEADER));

    const c = {
      processed: job.processed,
      created: job.created,
      updated: job.updated,
      skipped: job.skipped,
      failed: job.failed,
    };
    let map: Array<string | null> = [];
    let warnings: Record<string, unknown> = publicPart(w);
    let lastSave = Date.now();
    let since = 0;
    const checkpoint = async (): Promise<boolean> => {
      await new Promise<void>((r) => (errOut.writableNeedDrain ? errOut.once('drain', r) : r()));
      errorsBytes = (await stat(errorsPath)).size;
      const cur = await prisma.dataJob.update({
        where: { id },
        data: {
          ...c,
          warnings: { ...warnings, _errorsBytes: errorsBytes, _errorRows: errorRows },
        },
        select: { cancelRequested: true },
      });
      emitTo(rooms.user(job.requestedById), 'data.job.progress', { jobId: id, phase, ...c });
      await renew();
      lastSave = Date.now();
      since = 0;
      return cur.cancelRequested;
    };
    const writeError = async (row: number, field: string, code: string, raw: string) => {
      c.failed += 1;
      if (errorRows >= dataConfig.maxErrorRows) return;
      errorRows += 1;
      await writeAsync(errOut, csvLine([String(row), field, code, MESSAGES[code] ?? code, raw]));
    };

    try {
      let total = 0;
      for await (const rec of readCsv(dataAbsPath(job.sourceFile))) {
        if (rec.row === 1) {
          const r = mapHeader(rec.fields, h.columns);
          if (r.missing.length) {
            await endAsync(errOut);
            await failDataJob(id, 'DATA_MISSING_COLUMNS', { missingColumns: r.missing });
            return null;
          }
          map = r.map;
          if (r.unknown.length) warnings = { ...warnings, unknownColumns: r.unknown };
          continue;
        }
        total += 1;
        if (total > dataConfig.maxRows) {
          await endAsync(errOut);
          await failDataJob(id, 'DATA_FILE_INVALID', {
            reason: 'TOO_MANY_ROWS',
            maxRows: dataConfig.maxRows,
          });
          return null;
        }
        if (total <= c.processed) continue;
        const row: Record<string, string> = {};
        map.forEach((key, idx) => {
          if (key) row[key] = (rec.fields[idx] ?? '').trim();
        });
        if (rec.tooLong) {
          await writeError(rec.row, '', 'IMPORT_ROW_TOO_LONG', rec.raw);
        } else {
          const miss = h.columns.find((col) => col.required && !row[col.key]);
          if (miss) {
            await writeError(rec.row, miss.key, 'IMPORT_ROW_REQUIRED_MISSING', rec.raw);
          } else {
            try {
              const r = await h.importRow(row, {
                segment: job.segment,
                actor,
                opts,
                dryRun,
                jobId: id,
              });
              if (r === 'CREATED') c.created += 1;
              else if (r === 'UPDATED') c.updated += 1;
              else c.skipped += 1;
            } catch (err) {
              if (err instanceof DataRowError) {
                await writeError(rec.row, err.field ?? '', err.code, rec.raw);
              } else if (err instanceof AppError) {
                await writeError(rec.row, '', err.code, rec.raw);
              } else {
                logDataError(err, id);
                await writeError(rec.row, '', 'IMPORT_ROW_UNKNOWN', rec.raw);
              }
            }
          }
        }
        c.processed += 1;
        since += 1;
        if (since >= dataConfig.progressEvery || Date.now() - lastSave >= dataConfig.progressMs) {
          if (await checkpoint()) {
            await endAsync(errOut);
            return finish(id, 'CANCELLED', c, warnings, errorsRel, total);
          }
        }
      }
      if (await checkpoint()) {
        await endAsync(errOut);
        return finish(id, 'CANCELLED', c, warnings, errorsRel, total);
      }
      await endAsync(errOut);
      return finish(id, dryRun ? 'AWAITING_CONFIRM' : 'DONE', c, warnings, errorsRel, total);
    } catch (err) {
      await endAsync(errOut);
      if (err instanceof CsvFileError) {
        await failDataJob(id, err.code);
        return null;
      }
      throw err;
    }
  });
}

function publicPart(w: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(w).filter(([k]) => !k.startsWith('_')));
}

async function finish(
  id: string,
  status: 'AWAITING_CONFIRM' | 'DONE' | 'CANCELLED',
  c: { processed: number; created: number; updated: number; skipped: number; failed: number },
  warnings: Record<string, unknown>,
  errorsRel: string,
  total: number,
) {
  const now = new Date();
  const final = status !== 'AWAITING_CONFIRM';
  await prisma.dataJob.update({
    where: { id },
    data: {
      ...c,
      status,
      totalRows: total,
      errorsFile: errorsRel,
      warnings: warnings as Prisma.InputJsonValue,
      ...(final ? { finishedAt: now, expiresAt: await dataExpiry(now) } : {}),
    },
  });
  if (final) await dataJobFinished(id);
  else {
    const j = await prisma.dataJob.findUniqueOrThrow({
      where: { id },
      select: { requestedById: true },
    });
    emitTo(rooms.user(j.requestedById), 'data.job.updated', { jobId: id });
  }
  return { status, ...c };
}

/** Sarlavha → handler kalitlari (kichik harf, chekka bo'shliqsiz; `aliases` va kalitning o'zi). */
export function mapHeader(
  header: string[],
  columns: Array<{ key: string; aliases: string[]; required: boolean }>,
): { map: Array<string | null>; missing: string[]; unknown: string[] } {
  const lookup = new Map<string, string>();
  for (const c of columns) {
    lookup.set(c.key.toLowerCase(), c.key);
    for (const a of c.aliases) lookup.set(a.trim().toLowerCase(), c.key);
  }
  const used = new Set<string>();
  const unknown: string[] = [];
  const map = header.map((raw) => {
    const name = raw.trim().toLowerCase();
    const key = lookup.get(name);
    if (!key || used.has(key)) {
      if (name) unknown.push(raw.trim());
      return null;
    }
    used.add(key);
    return key;
  });
  const missing = columns.filter((c) => c.required && !used.has(c.key)).map((c) => c.key);
  return { map, missing, unknown };
}

export async function runExportJob(id: string): Promise<unknown> {
  return withLease(id, async (renew) => {
    const job = await claimDataJob(id, 'EXPORT');
    if (!job) return { skipped: true };
    const h = getDataEntity(job.entity);
    if (!h) {
      await failDataJob(id, 'DATA_ENTITY_UNKNOWN');
      return null;
    }
    const actor = await jobActor(job);
    if (!actor.permissions.has(h.exportPermission)) {
      await failDataJob(id, 'FORBIDDEN');
      return null;
    }
    const filters = ((job.options ?? {}) as { filters?: unknown }).filters ?? null;
    const resultRel = dataRelPath('exports', `${id}.csv`);
    const path = dataAbsPath(resultRel);
    await mkdir(workDir('exports'), { recursive: true });
    // Eksport qayta boshlanganda boshidan yoziladi (natija fayli bitta, qisqa ish).
    const out = createWriteStream(path, { flags: 'w', mode: 0o600 });
    let header: string[] | null = null;
    let rows = 0;
    try {
      for await (const batch of h.exportRows({ segment: job.segment, actor, filters })) {
        if (!header) {
          const keys = new Set<string>(h.columns.map((c) => c.key));
          for (const r of batch) for (const k of Object.keys(r)) keys.add(k);
          header = [...keys];
          await writeAsync(out, CSV_BOM + csvLine(header));
        }
        const cols = header;
        await writeAsync(out, batch.map((r) => csvLine(cols.map((k) => r[k] ?? ''))).join(''));
        rows += batch.length;
        const cur = await prisma.dataJob.update({
          where: { id },
          data: { processed: rows },
          select: { cancelRequested: true },
        });
        emitTo(rooms.user(job.requestedById), 'data.job.progress', {
          jobId: id,
          phase: 'EXPORT',
          processed: rows,
        });
        await renew();
        if (cur.cancelRequested) {
          await endAsync(out);
          await rm(path, { force: true });
          const now = new Date();
          await prisma.dataJob.update({
            where: { id },
            data: { status: 'CANCELLED', finishedAt: now, expiresAt: await dataExpiry(now) },
          });
          await dataJobFinished(id);
          return { status: 'CANCELLED' };
        }
      }
      if (!header) await writeAsync(out, CSV_BOM + csvLine(h.columns.map((c) => c.key)));
      await endAsync(out);
      const now = new Date();
      await prisma.dataJob.update({
        where: { id },
        data: {
          status: 'DONE',
          processed: rows,
          totalRows: rows,
          created: 0,
          resultFile: resultRel,
          finishedAt: now,
          expiresAt: await dataExpiry(now),
        },
      });
      await dataJobFinished(id);
      return { status: 'DONE', rows };
    } catch (err) {
      await endAsync(out);
      await rm(path, { force: true });
      throw err;
    }
  });
}

export async function processData(job: Job): Promise<unknown> {
  const d = job.data as { id: string; phase: 'VALIDATE' | 'APPLY' | 'EXPORT' };
  try {
    if (job.name === 'data:export') return await runExportJob(d.id);
    return await runImportJob(d.id, d.phase as 'VALIDATE' | 'APPLY');
  } catch (err) {
    logDataError(err, d.id);
    // Oxirgi urinish ham xato bersa ish `FAILED`.
    if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
      await failDataJob(d.id, 'DATA_JOB_FAILED').catch(() => undefined);
    }
    throw err;
  }
}
