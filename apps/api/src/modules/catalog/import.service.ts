import { createHash } from 'node:crypto';
import { open as fsOpen, readFile, unlink } from 'node:fs/promises';
import {
  CATALOG_LIMITS,
  codeDigits,
  HAN_RE,
  normalizeCode,
  toSearchText,
  transliterate,
} from '@azauto/shared';
import ExcelJS from 'exceljs';
import type { Actor } from '../../lib/actor.js';
import { getAiProvider } from '../../lib/ai.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { type Prisma, prisma, transaction } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { rooms } from '../../lib/socket.js';
import { publish8 } from '../delivery/delivery.events.js';
import { deleteFile } from '../files/files.service.js';
import { getSetting } from '../settings/settings.service.js';
import {
  activeCodeTypes,
  matchesPattern,
  primaryType,
  type CodeType,
} from './codeTypes.service.js';
import type { MemFile } from './multipart.js';
import { storeImage } from './images.service.js';
import { invalidateStats } from './stats.service.js';

/** Zavod katalogi importi (8.9.4), chizmalar va xitoycha nomlar tarjimasi (8.9.11). */

export const CATALOG_JOBS = {
  import: 'catalog.import',
  translate: 'catalog.translate',
  cleanup: 'catalog.images.cleanup',
} as const;

const MAX_ERRORS = 50;
const CHUNK = 500;

export async function startImport(
  actor: Actor,
  input: { path: string; filename: string; mode: string | undefined },
): Promise<{ jobId: string }> {
  const mode = input.mode ?? 'UPSERT';
  if (mode !== 'UPSERT' && mode !== 'REPLACE') {
    await unlink(input.path).catch(() => undefined);
    throw validationError({ mode: ['INVALID'] });
  }
  const job = await prisma.catalogImportJob.create({
    data: {
      mode,
      fileKey: input.path,
      fileName: input.filename.slice(0, 200),
      createdById: actor.userId,
    },
  });
  await getQueue(QUEUES.catalog).add(
    CATALOG_JOBS.import,
    { id: job.id },
    { jobId: `catalog-import-${job.id}`, attempts: 1 },
  );
  return { jobId: job.id };
}

export async function getImportJob(id: string) {
  const j = await prisma.catalogImportJob.findUnique({ where: { id } });
  if (!j) throw new AppError('NOT_FOUND');
  return {
    id: j.id,
    status: j.status,
    mode: j.mode,
    fileName: j.fileName,
    total: j.total,
    created: j.created,
    updated: j.updated,
    skipped: j.skipped,
    errors: j.errors,
    createdAt: j.createdAt,
    finishedAt: j.finishedAt,
  };
}

// --- Fayl o'qish ---

function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    const o = v as { text?: unknown; result?: unknown; richText?: Array<{ text: string }> };
    if (o.richText) return o.richText.map((r) => r.text).join('');
    if (o.text !== undefined) return cellText(o.text);
    if (o.result !== undefined) return cellText(o.result);
    if (v instanceof Date) return v.toISOString();
    return '';
  }
  if (typeof v === 'string') return v;
  return typeof v === 'number' || typeof v === 'boolean' ? String(v) : '';
}

/** RFC 4180 CSV (ajratgich bosh qatordan: `,` yoki `;`). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.slice(0, src.indexOf('\n') === -1 ? src.length : src.indexOf('\n'));
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

async function readTable(path: string): Promise<string[][]> {
  const fh = await fsOpen(path, 'r');
  const head = Buffer.alloc(4);
  await fh.read(head, 0, 4, 0);
  await fh.close();
  if (head[0] === 0x50 && head[1] === 0x4b) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path);
    const ws = wb.worksheets[0];
    if (!ws) return [];
    const out: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (r) => {
      const vals = (r.values as unknown[]).slice(1);
      out.push(vals.map(cellText));
    });
    return out;
  }
  const buf = await readFile(path);
  const text = buf.toString('utf8');
  if (text.includes('�'))
    throw new AppError('CATALOG_IMPORT_INVALID', { details: { reason: 'ENCODING' } });
  return parseCsv(text);
}

// --- Qatorlarni tayyorlash ---

interface Prepared {
  rowNo: number;
  vehicleOriginal: string;
  vehicleLatin: string | null;
  positionCode: string | null;
  rowHash: string;
  codes: Array<{ typeKey: string; value: string; norm: string; digits: string; position: number }>;
  searchText: string;
}

function latinOf(v: string, cache: Map<string, string | null>): string | null {
  if (HAN_RE.test(v)) return cache.get(v) ?? null;
  return /[Ѐ-ӿ]/.test(v) ? transliterate(v) : v;
}

export function rowHashOf(vehicle: string, position: string | null, norms: string[]): string {
  return createHash('sha1')
    .update([vehicle, position ?? '', ...[...norms].sort()].join('|'))
    .digest('hex');
}

function searchTextOf(vehicleLatin: string | null, codes: Prepared['codes']): string {
  return toSearchText(vehicleLatin, ...codes.flatMap((c) => [c.value, c.norm]));
}

// --- Ish ---

export async function processImport(jobId: string): Promise<void> {
  const job = await prisma.catalogImportJob.findUnique({ where: { id: jobId } });
  if (!job || job.status === 'DONE' || job.status === 'FAILED') return;
  await prisma.catalogImportJob.update({ where: { id: jobId }, data: { status: 'RUNNING' } });
  const errors: Array<{ row: number; message: string }> = [];
  const addErr = (row: number, message: string) => {
    if (errors.length < MAX_ERRORS) errors.push({ row, message });
  };
  try {
    const table = await readTable(job.fileKey);
    const header = (table[0] ?? []).map((h) => h.trim());
    const types = await activeCodeTypes();
    const positions = await getSetting('catalog.positions');
    const col = new Map<string, number>();
    const typeCols: Array<{ t: CodeType; i: number }> = [];
    header.forEach((h, i) => {
      const k = h.toLowerCase();
      if (k === 'vehicle' || k === 'position') col.set(k, i);
      else {
        const t = types.find((x) => x.key === h.toUpperCase());
        if (t) typeCols.push({ t, i });
        else if (h) addErr(1, `UNKNOWN_COLUMN: ${h}`);
      }
    });
    if (!col.has('vehicle') || !typeCols.length) {
      throw new AppError('CATALOG_IMPORT_INVALID', { details: { reason: 'HEADER' } });
    }
    const posOf = (s: string): string | null | undefined => {
      const v = s.trim().toLowerCase();
      if (!v) return null;
      return positions.find((p) =>
        [p.code.toLowerCase(), p.nameUz.toLowerCase(), p.nameRu.toLowerCase()].includes(v),
      )?.code;
    };
    const han = new Set<string>();
    for (const r of table.slice(1)) {
      const v = (r[col.get('vehicle')!] ?? '').trim();
      if (HAN_RE.test(v)) han.add(v);
    }
    const known = han.size
      ? await prisma.catalogVehicleName.findMany({ where: { original: { in: [...han] } } })
      : [];
    const cache = new Map(known.map((k) => [k.original, k.latin]));
    if (han.size) {
      await prisma.catalogVehicleName.createMany({
        data: [...han].map((original) => ({ original })),
        skipDuplicates: true,
      });
    }

    const prepared: Prepared[] = [];
    const seen = new Set<string>();
    let skipped = 0;
    for (const [idx, r] of table.slice(1).entries()) {
      const rowNo = idx + 2;
      const vehicle = (r[col.get('vehicle')!] ?? '').trim();
      if (!vehicle) {
        addErr(rowNo, 'VEHICLE_REQUIRED');
        skipped++;
        continue;
      }
      const pos = col.has('position') ? posOf(r[col.get('position')!] ?? '') : null;
      if (pos === undefined) {
        addErr(rowNo, 'POSITION_INVALID');
        skipped++;
        continue;
      }
      const codes: Prepared['codes'] = [];
      let bad: string | null = null;
      for (const { t, i } of typeCols) {
        for (const raw of (r[i] ?? '').split(/[,;]/)) {
          const value = raw.trim();
          if (!value) continue;
          const norm = normalizeCode(value);
          if (!matchesPattern(t, norm)) {
            bad = `CODE_INVALID: ${t.key} ${value}`;
            break;
          }
          if (!codes.some((c) => c.typeKey === t.key && c.norm === norm)) {
            codes.push({
              typeKey: t.key,
              value,
              norm,
              digits: codeDigits(norm),
              position: codes.length,
            });
          }
        }
        if (bad) break;
      }
      if (bad || !codes.length) {
        addErr(rowNo, bad ?? 'NO_CODES');
        skipped++;
        continue;
      }
      const rowHash = rowHashOf(
        vehicle,
        pos,
        codes.map((c) => `${c.typeKey}:${c.norm}`),
      );
      if (seen.has(rowHash)) {
        skipped++;
        continue;
      }
      seen.add(rowHash);
      const vehicleLatin = latinOf(vehicle, cache);
      prepared.push({
        rowNo,
        vehicleOriginal: vehicle,
        vehicleLatin,
        positionCode: pos,
        rowHash,
        codes,
        searchText: searchTextOf(vehicleLatin, codes),
      });
    }

    let created = 0;
    let updated = 0;
    for (let i = 0; i < prepared.length; i += CHUNK) {
      const chunk = prepared.slice(i, i + CHUNK);
      await transaction(async (tx) => {
        const res = await tx.$queryRaw<Array<{ id: string; rowHash: string; inserted: boolean }>>`
          INSERT INTO "CatalogFactoryRow" (id, "rowHash", "vehicleOriginal", "vehicleLatin", "positionCode", "searchText", "importJobId", "updatedAt")
          SELECT gen_random_uuid(), x.h, x.v, x.l, x.p, x.s, ${jobId}::uuid, now()
          FROM unnest(${chunk.map((c) => c.rowHash)}::text[], ${chunk.map((c) => c.vehicleOriginal)}::text[],
            ${chunk.map((c) => c.vehicleLatin)}::text[], ${chunk.map((c) => c.positionCode)}::text[],
            ${chunk.map((c) => c.searchText)}::text[]) AS x(h, v, l, p, s)
          ON CONFLICT ("rowHash") DO UPDATE SET "isDeleted" = false, "importJobId" = EXCLUDED."importJobId", "updatedAt" = now()
          RETURNING id, "rowHash", (xmax = 0) AS inserted`;
        const fresh = res.filter((x) => x.inserted);
        created += fresh.length;
        updated += res.length - fresh.length;
        const byHash = new Map(chunk.map((c) => [c.rowHash, c]));
        const codeRows = fresh.flatMap((x) =>
          byHash
            .get(x.rowHash)!
            .codes.map((c) => ({ factoryRowId: x.id, kind: 'STANDARD' as const, ...c })),
        );
        if (codeRows.length) await tx.catalogCode.createMany({ data: codeRows });
      });
    }
    if (job.mode === 'REPLACE') {
      await transaction(async (tx) => {
        const gone = await tx.$queryRaw<Array<{ id: string }>>`
          UPDATE "CatalogFactoryRow" SET "isDeleted" = true, "updatedAt" = now()
          WHERE NOT "isDeleted" AND ("importJobId" IS DISTINCT FROM ${jobId}::uuid) RETURNING id`;
        if (gone.length) {
          // Kartochka qoladi, asoslanish uziladi (8.9.4).
          await tx.catalogCard.updateMany({
            where: { basedOnFactoryRowId: { in: gone.map((g) => g.id) } },
            data: { basedOnFactoryRowId: null },
          });
        }
      });
    }
    await finish(jobId, {
      status: 'DONE',
      total: table.length - 1,
      created,
      updated,
      skipped,
      errors,
    });
  } catch (err) {
    if (!(err instanceof AppError)) logger.error({ err, jobId }, 'katalog importi xato');
    addErr(0, err instanceof AppError ? err.code : 'INTERNAL');
    await finish(jobId, { status: 'FAILED', total: 0, created: 0, updated: 0, skipped: 0, errors });
  } finally {
    await unlink(job.fileKey).catch(() => undefined);
  }
}

async function finish(
  jobId: string,
  r: {
    status: 'DONE' | 'FAILED';
    total: number;
    created: number;
    updated: number;
    skipped: number;
    errors: unknown[];
  },
) {
  await transaction(async (tx) => {
    await tx.catalogImportJob.update({
      where: { id: jobId },
      data: { ...r, errors: r.errors as Prisma.InputJsonValue, finishedAt: new Date() },
    });
    await publish8(
      tx,
      'catalog.import_finished',
      { jobId, status: r.status, created: r.created, updated: r.updated },
      [rooms.admins],
    );
  });
  await invalidateStats();
  if (r.status === 'DONE') await scheduleTranslateSoon();
}

/** Import tugagach 20 soniyadan keyin tarjima (8.9.11). */
export async function scheduleTranslateSoon(): Promise<void> {
  await getQueue(QUEUES.catalog).add(CATALOG_JOBS.translate, {}, { delay: 20_000, attempts: 1 });
}

// --- Tarjima (8.9.11) ---

/** Bir partiya (≤ 50 noyob nom). Provayder yo'q bo'lsa hech narsa qilmaydi. Qaytaradi: o'girilganlar soni. */
export async function processTranslate(): Promise<number> {
  const provider = getAiProvider();
  if (!provider || !(await provider.isEnabled('CAR_NAME_TRANSLATE'))) return 0;
  const batch = await prisma.catalogVehicleName.findMany({
    where: { latin: null, attempts: { lt: CATALOG_LIMITS.translateAttempts } },
    orderBy: { original: 'asc' },
    take: CATALOG_LIMITS.translateBatch,
  });
  if (!batch.length) return 0;
  const names = batch.map((b) => b.original);
  let result: Array<{ original: string; latin: string }> = [];
  try {
    const r = await provider.run(
      'CAR_NAME_TRANSLATE',
      { names },
      { actor: SYSTEM_ACTOR, priority: 'BACKGROUND' },
    );
    result = Array.isArray(r.data) ? r.data : [];
  } catch (err) {
    logger.warn({ err }, 'mashina nomlari tarjimasi xato');
  }
  const ok = new Map(
    result
      .filter(
        (x) =>
          x &&
          typeof x.original === 'string' &&
          typeof x.latin === 'string' &&
          x.latin.trim() &&
          names.includes(x.original),
      )
      .map((x) => [x.original, x.latin.trim().slice(0, 200)]),
  );
  for (const original of names) {
    const latin = ok.get(original);
    if (!latin) {
      await prisma.catalogVehicleName.update({
        where: { original },
        data: { attempts: { increment: 1 } },
      });
      continue;
    }
    await transaction(async (tx) => {
      await tx.catalogVehicleName.update({
        where: { original },
        data: { latin, translatedAt: new Date(), attempts: { increment: 1 } },
      });
      await tx.$executeRaw`
        UPDATE "CatalogFactoryRow" SET "vehicleLatin" = ${latin},
          "searchText" = trim(${toSearchText(latin)} || ' ' || "searchText"), "updatedAt" = now()
        WHERE "vehicleOriginal" = ${original} AND "vehicleLatin" IS NULL`;
    });
  }
  if (ok.size) await invalidateStats();
  return ok.size;
}

// --- Chizmalar (8.9.4) ---

export async function attachDrawings(actor: Actor, files: MemFile[]) {
  const primary = primaryType(await activeCodeTypes());
  const unmatched: string[] = [];
  const invalid: string[] = [];
  let attached = 0;
  for (const f of files) {
    const norm = normalizeCode(f.filename.replace(/\.[^.]*$/, ''));
    const rows =
      norm && primary
        ? await prisma.$queryRaw<Array<{ id: string }>>`
          SELECT DISTINCT c."factoryRowId" AS id FROM "CatalogCode" c JOIN "CatalogFactoryRow" r ON r.id = c."factoryRowId"
          WHERE c.kind = 'STANDARD' AND c."typeKey" = ${primary.key} AND c.norm = ${norm} AND NOT r."isDeleted"`
        : [];
    if (!rows.length) {
      unmatched.push(f.filename);
      continue;
    }
    let first: Awaited<ReturnType<typeof storeImage>>;
    try {
      first = await storeImage(f.buffer, {
        name: f.filename,
        actor,
        userId: actor.userId,
        factoryRowId: rows[0]!.id,
      });
    } catch (err) {
      if (err instanceof AppError) {
        invalid.push(f.filename);
        continue;
      }
      throw err;
    }
    const img = await prisma.catalogImage.findUniqueOrThrow({ where: { id: first.id } });
    // Eski chizmalar olib tashlanadi; bir fayl hamma mos qatorga (fayl nusxalanmaydi).
    const old = await prisma.catalogImage.findMany({
      where: { factoryRowId: { in: rows.map((r) => r.id) }, id: { not: img.id } },
    });
    await prisma.catalogImage.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
    for (const o of old) {
      const still = await prisma.catalogImage.count({ where: { fileId: o.fileId } });
      if (!still) {
        await deleteFile(o.fileId);
        await deleteFile(o.thumbFileId);
      }
    }
    if (rows.length > 1) {
      await prisma.catalogImage.createMany({
        data: rows.slice(1).map((r) => ({
          factoryRowId: r.id,
          fileId: img.fileId,
          thumbFileId: img.thumbFileId,
          width: img.width,
          height: img.height,
          bytes: img.bytes,
          uploadedById: actor.userId,
        })),
      });
    }
    attached++;
  }
  return { attached, unmatched, invalid };
}
