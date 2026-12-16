import '../analytics/analytics.events.js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import pg from 'pg';
import { permissionsOf } from '@azauto/shared';
import { env } from '../../config/env.js';
import { metaOf, type Actor } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { cleanupReport } from '../../lib/registries.js';
import { emitTo, rooms } from '../../lib/socket.js';
import { localDate } from '../../lib/time.js';
import { writeAudit } from '../audit/audit.service.js';
import { getCompanyTimezone } from '../settings/settings.service.js';
import { backupConfig, freshLimitMs } from './backup.config.js';
import { deriveKey, encryptFile, sha256File, type BackupKey } from './crypto.js';
import { pgDump, pgRestoreList } from './pgtools.js';
import { getRemoteStore, type RemoteStore } from './s3.js';

/**
 * Zaxira (7.8). Bir vaqtda bitta zaxira: PostgreSQL session advisory lock (7001) alohida ulanishda
 * (Redis'ga bog'liq emas, ikki konteynerdan ham). Hamma tashqi buyruq `execFile` bilan.
 */

export type BackupKindT = 'SCHEDULED' | 'MANUAL' | 'PRE_RESTORE' | 'PRE_DEPLOY' | 'VERIFY';

export const BACKUP_LOCK = 7001;
const API_GATE_LOCK = 7003;

export const backupTuning = {
  uploadAttempts: 3,
  retryDelayMs: 1000,
  resendLimit: 3,
  /** Qulfsiz `RUNNING` yozuv shundan eski va navbatda ishi yo'q bo'lsa — uzilgan ish. */
  interruptedAfterMs: 2 * 60_000,
};

const isPre = (k: BackupKindT) => k === 'PRE_RESTORE' || k === 'PRE_DEPLOY';
const sub = (k: BackupKindT) => (isPre(k) ? 'pre-restore' : 'db');

/** `azauto-{kind}-{YYYYMMDD-HHmmss}.dump[.enc]` (UTC vaqt). */
export function backupFileName(kind: BackupKindT, at: Date, encrypted: boolean): string {
  const ts = at.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `azauto-${kind.toLowerCase()}-${ts}.dump${encrypted ? '.enc' : ''}`;
}

const NAME_RE = /^azauto-([a-z_]+)-(\d{8})-(\d{6})\.dump(\.enc)?$/;
export function parseBackupName(name: string): { kind: string; at: Date } | null {
  const m = NAME_RE.exec(name);
  if (!m) return null;
  const [d, t] = [m[2]!, m[3]!];
  const at = new Date(
    `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}Z`,
  );
  return Number.isNaN(at.getTime()) ? null : { kind: m[1]!.toUpperCase(), at };
}

// --- Qulf ---

export async function isBackupRunning(): Promise<boolean> {
  const [r] = await prisma.$queryRaw<Array<{ held: boolean }>>`
    SELECT EXISTS (
      SELECT 1 FROM pg_locks l JOIN pg_database d ON d.oid = l.database
      WHERE l.locktype = 'advisory' AND l.classid = 0 AND l.objid = ${BACKUP_LOCK}
        AND l.objsubid = 1 AND l.granted AND d.datname = current_database()
    ) AS held`;
  return !!r?.held;
}

async function acquireLock(): Promise<pg.Client | null> {
  const c = new pg.Client({ connectionString: env.DATABASE_URL });
  await c.connect();
  const r = await c.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1::bigint) AS ok', [
    BACKUP_LOCK,
  ]);
  if (r.rows[0]?.ok) return c;
  await c.end();
  return null;
}

async function releaseLock(c: pg.Client): Promise<void> {
  await c.query('SELECT pg_advisory_unlock($1::bigint)', [BACKUP_LOCK]).catch(() => undefined);
  await c.end().catch(() => undefined);
}

// --- Yordamchilar ---

async function ensureDirs(root: string): Promise<void> {
  for (const d of ['', 'db', 'pre-restore', 'tmp']) {
    await mkdir(join(root, d), { recursive: true, mode: 0o700 });
  }
}

function progress(runId: string, stage: string): void {
  emitTo(rooms.admins, 'backup.progress', { runId, stage });
}

async function retry<T>(fn: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 0; i < backupTuning.uploadAttempts; i += 1) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (i < backupTuning.uploadAttempts - 1) {
        await new Promise((r) => setTimeout(r, backupTuning.retryDelayMs * 2 ** i));
      }
    }
  }
  throw last;
}

class BackupFail extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

// --- Fayllar zaxirasi (7.8.3/5) ---

const FILES_EXCLUDE = ['exports/', 'imports/', 'print/', 'tmp/', 'backup/', 'media/sticker-cache/'];

type Manifest = Record<string, { size: number; mtimeMs: number }>;

async function* walkFiles(root: string, dir = root): AsyncGenerator<string> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walkFiles(root, p);
    else if (e.isFile()) yield p;
  }
}

export async function backupFiles(
  remote: RemoteStore,
  key: BackupKey,
): Promise<{ uploaded: number; skipped: number; errors: number }> {
  const root = resolve(backupConfig.filesDir);
  const localDir = backupConfig.localDir ? resolve(backupConfig.localDir) : null;
  const manifestPath = join(backupConfig.localDir!, 'files-manifest.json');
  let manifest: Manifest;
  try {
    manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Manifest;
  } catch {
    manifest = {};
  }
  const maxBytes = backupConfig.filesMaxMb * 1024 * 1024;
  const tmp = join(backupConfig.localDir!, 'tmp', 'file.enc');
  const r = { uploaded: 0, skipped: 0, errors: 0 };
  for await (const abs of walkFiles(root)) {
    if (localDir && (abs === localDir || abs.startsWith(localDir + sep))) continue;
    const rel = relative(root, abs).split(sep).join('/');
    if (FILES_EXCLUDE.some((p) => rel.startsWith(p))) continue;
    try {
      const s = await stat(abs);
      if (s.size > maxBytes) {
        r.skipped += 1;
        continue;
      }
      const m = manifest[rel];
      if (m && m.size === s.size && m.mtimeMs === s.mtimeMs) continue;
      await encryptFile(abs, tmp, key);
      await retry(() => remote.put(`files/${rel}.enc`, tmp));
      manifest[rel] = { size: s.size, mtimeMs: s.mtimeMs };
      r.uploaded += 1;
    } catch (err) {
      logger.warn({ err, rel }, 'backup: fayl yuborilmadi');
      r.errors += 1;
    }
  }
  await rm(tmp, { force: true });
  await writeFile(manifestPath, JSON.stringify(manifest), { mode: 0o600 });
  return r;
}

// --- Saqlash muddati (7.8.5) ---

async function pruneLocal(dir: string, keep: number): Promise<void> {
  const names = (await readdir(dir).catch(() => [] as string[]))
    .map((n) => ({ n, p: parseBackupName(n) }))
    .filter((x) => x.p)
    .sort((a, b) => b.p!.at.getTime() - a.p!.at.getTime());
  for (const x of names.slice(keep)) await rm(join(dir, x.n), { force: true });
}

/** Tashqi joyda: 2 kun — hammasi; `keepDays` gacha — har kunning birinchisi va PRE_*; eskisi o'chadi. */
export function remoteToDelete(keys: string[], now: Date, tz: string, keepDays: number): string[] {
  const parsed = keys
    .map((k) => ({ k, p: parseBackupName(k.slice(k.lastIndexOf('/') + 1)) }))
    .filter((x) => x.p)
    .sort((a, b) => a.p!.at.getTime() - b.p!.at.getTime());
  const firstOfDay = new Set<string>();
  const seen = new Set<string>();
  for (const x of parsed) {
    const day = localDate(x.p!.at, tz);
    if (!seen.has(day)) {
      seen.add(day);
      firstOfDay.add(x.k);
    }
  }
  const out: string[] = [];
  for (const x of parsed) {
    const age = now.getTime() - x.p!.at.getTime();
    if (age <= 2 * 86_400_000) continue;
    if (age > keepDays * 86_400_000) {
      out.push(x.k);
      continue;
    }
    if (x.p!.kind === 'PRE_RESTORE' || x.p!.kind === 'PRE_DEPLOY') continue;
    if (!firstOfDay.has(x.k)) out.push(x.k);
  }
  return out;
}

export async function applyRetention(
  remote: RemoteStore | null,
  now = new Date(),
): Promise<number> {
  if (backupConfig.localDir) {
    await pruneLocal(join(backupConfig.localDir, 'db'), backupConfig.localKeep);
    await pruneLocal(join(backupConfig.localDir, 'pre-restore'), backupConfig.preRestoreKeep);
  }
  if (!remote) return 0;
  const objs = await remote.list('db/');
  const del = remoteToDelete(
    objs.map((o) => o.key),
    now,
    await getCompanyTimezone(),
    backupConfig.remoteKeepDays,
  );
  for (const k of del) await remote.delete(k);
  return del.length;
}

/** Oldin yuborilmay qolgan mahalliy nusxalar (eng yangisidan, 3 tagacha). */
async function resendPending(remote: RemoteStore, exceptId: string): Promise<void> {
  const rows = await prisma.backupRun.findMany({
    where: {
      status: 'OK',
      remoteStatus: { in: ['FAILED', 'PENDING'] },
      encrypted: true,
      id: { not: exceptId },
    },
    orderBy: { startedAt: 'desc' },
    take: backupTuning.resendLimit,
  });
  for (const r of rows) {
    const p = localPathOf(r.kind, r.fileName);
    if (!p || !existsSync(p)) continue;
    try {
      await retry(() => remote.put(`db/${r.fileName}`, p, { sha256: r.sha256 ?? '' }));
      await prisma.backupRun.update({
        where: { id: r.id },
        data: { remoteStatus: 'OK', remoteKey: `db/${r.fileName}` },
      });
    } catch (err) {
      logger.warn({ err, runId: r.id }, 'backup: qayta yuborilmadi');
    }
  }
}

export function localPathOf(kind: BackupKindT, fileName: string | null): string | null {
  if (!backupConfig.localDir || !fileName) return null;
  return join(backupConfig.localDir, sub(kind), fileName);
}

// --- Asosiy oqim (7.8.3) ---

export interface RunBackupInput {
  kind: BackupKindT;
  requestedById?: string | null;
  /** API yaratgan `BackupRun` (navbat orqali). */
  runId?: string;
  /** Zaxira qilinadigan baza (standart `backupConfig.databaseUrl`; tiklashda joriy baza). */
  databaseUrl?: string;
}

export interface RunBackupResult {
  runId: string;
  status: 'OK' | 'FAILED';
  error: string | null;
  fileName: string | null;
  path: string | null;
}

export async function runBackup(i: RunBackupInput): Promise<RunBackupResult> {
  const lock = await acquireLock();
  if (!lock) {
    if (i.runId) {
      await prisma.backupRun.updateMany({
        where: { id: i.runId, status: 'RUNNING' },
        data: { status: 'FAILED', error: 'BACKUP_ALREADY_RUNNING', finishedAt: new Date() },
      });
    }
    throw new AppError('BACKUP_ALREADY_RUNNING');
  }
  const remote = getRemoteStore();
  const run = i.runId
    ? await prisma.backupRun.update({
        where: { id: i.runId },
        data: { status: 'RUNNING', startedAt: new Date() },
      })
    : await prisma.backupRun.create({
        data: { kind: i.kind, status: 'RUNNING', requestedById: i.requestedById ?? null },
      });
  const started = run.startedAt;
  let tmpDump: string | null = null;
  let finalPath: string | null = null;
  const result: RunBackupResult = {
    runId: run.id,
    status: 'FAILED',
    error: null,
    fileName: null,
    path: null,
  };
  try {
    if (!backupConfig.localDir) throw new BackupFail('BACKUP_LOCAL_DIR_MISSING');
    const root = backupConfig.localDir;
    await ensureDirs(root);
    // 1. Bo'sh joy: oxirgi dump hajmining 2 baravari.
    const lastOk = await prisma.backupRun.findFirst({
      where: { status: 'OK', dbBytes: { not: null } },
      orderBy: { startedAt: 'desc' },
      select: { dbBytes: true },
    });
    if (lastOk?.dbBytes) {
      const s = await statfs(root);
      if (BigInt(s.bavail) * BigInt(s.bsize) < lastOk.dbBytes * 2n)
        throw new BackupFail('BACKUP_NO_SPACE');
    }
    // 2. Baza.
    progress(run.id, 'DUMP');
    tmpDump = join(root, 'tmp', `${run.id}.dump`);
    try {
      await pgDump(i.databaseUrl ?? backupConfig.databaseUrl, tmpDump);
    } catch (err) {
      logger.error({ err }, 'backup: pg_dump xato');
      throw new BackupFail('BACKUP_DUMP_FAILED');
    }
    // 3. Tekshirish.
    progress(run.id, 'VERIFY');
    const size = (await stat(tmpDump)).size;
    if (size <= 0 || !(await pgRestoreList(tmpDump))) throw new BackupFail('BACKUP_VERIFY_FAILED');
    const sha = await sha256File(tmpDump);
    // 4. Shifrlash.
    const encrypted = !!backupConfig.passphrase;
    const fileName = backupFileName(i.kind, started, encrypted);
    finalPath = join(root, sub(i.kind), fileName);
    let key: BackupKey | null = null;
    if (encrypted) {
      progress(run.id, 'ENCRYPT');
      key = await deriveKey(backupConfig.passphrase!);
      await encryptFile(tmpDump, finalPath, key);
      await rm(tmpDump, { force: true });
    } else {
      await rename(tmpDump, finalPath);
    }
    tmpDump = null;
    await prisma.backupRun.update({
      where: { id: run.id },
      data: { fileName, dbBytes: BigInt(size), sha256: sha, encrypted },
    });
    // 5–6. Tashqi joy.
    let remoteStatus: 'NOT_CONFIGURED' | 'OK' | 'FAILED' = 'NOT_CONFIGURED';
    let remoteKey: string | null = null;
    let error: string | null = null;
    const files = { uploaded: 0, skipped: 0, errors: 0 };
    if (remote) {
      if (!key) {
        remoteStatus = 'FAILED';
        error = 'BACKUP_NO_PASSPHRASE';
      } else {
        if (backupConfig.storageDriver === 'local') {
          progress(run.id, 'FILES');
          Object.assign(files, await backupFiles(remote, key));
        }
        progress(run.id, 'UPLOAD');
        try {
          await retry(() => remote.put(`db/${fileName}`, finalPath!, { sha256: sha }));
          remoteStatus = 'OK';
          remoteKey = `db/${fileName}`;
        } catch (err) {
          logger.error({ err }, 'backup: tashqi joyga yuklanmadi');
          remoteStatus = 'FAILED';
          error = 'BACKUP_UPLOAD_FAILED';
        }
        await resendPending(remote, run.id);
      }
    }
    // 7. Tozalash.
    try {
      const deleted = await applyRetention(remote && key ? remote : null);
      await cleanupReport('7.backup.retention', { deleted });
    } catch (err) {
      logger.error({ err }, 'backup: saqlash muddati xato');
      await cleanupReport('7.backup.retention', { deleted: 0, error: String(err) });
    }
    await prisma.backupRun.update({
      where: { id: run.id },
      data: {
        status: 'OK',
        finishedAt: new Date(),
        remoteStatus,
        remoteKey,
        error,
        filesUploaded: files.uploaded,
        filesSkipped: files.skipped,
        filesErrors: files.errors,
      },
    });
    Object.assign(result, { status: 'OK', error, fileName, path: finalPath });
    await finish(run.id, i.kind, 'OK', remoteStatus);
    return result;
  } catch (err) {
    const code = err instanceof BackupFail ? err.code : 'BACKUP_FAILED';
    if (!(err instanceof BackupFail)) logger.error({ err }, 'backup xato');
    if (tmpDump) await rm(tmpDump, { force: true }).catch(() => undefined);
    if (finalPath && code !== 'BACKUP_NO_SPACE')
      await rm(finalPath, { force: true }).catch(() => undefined);
    await prisma.backupRun.update({
      where: { id: run.id },
      data: { status: 'FAILED', error: code, finishedAt: new Date() },
    });
    result.error = code;
    await finish(run.id, i.kind, 'FAILED', 'NOT_CONFIGURED');
    return result;
  } finally {
    await releaseLock(lock);
  }
}

async function finish(runId: string, kind: string, status: string, remoteStatus: string) {
  const payload = { runId, kind, status, remoteStatus };
  await domainEvents.emit('backup.finished', payload);
  emitTo(rooms.admins, 'backup.finished', payload);
}

// --- API (7.8.8) ---

/**
 * `POST /backups/run`: qo'lda zaxira navbatga. Bir vaqtda ikki so'rov ikki ish yaratmasligi uchun
 * tekshiruv va yozuv bitta tranzaksiyada (xact advisory lock 7003).
 */
export async function requestManualBackup(actor: Actor): Promise<{ runId: string }> {
  if (!backupConfig.localDir) throw new AppError('BACKUP_LOCAL_DIR_MISSING');
  const { getQueue, QUEUES } = await import('../../lib/queue.js');
  const run = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${API_GATE_LOCK}::bigint)`;
    if (await isBackupRunning()) throw new AppError('BACKUP_ALREADY_RUNNING');
    // Qulf hech kimda yo'q, lekin `RUNNING` yozuv bor: navbatda kutayotgan qo'lda zaxira (band)
    // yoki jarayon qulab qolgan ish (yozuv `FAILED / BACKUP_INTERRUPTED`, aks holda tugma
    // soatlab `409` berardi). `VERIFY` zaxira qulfini olmaydi va bu yerda hisobga kirmaydi.
    const running = await tx.backupRun.findMany({
      where: { status: 'RUNNING', kind: { not: 'VERIFY' } },
      select: { id: true, startedAt: true },
    });
    for (const r of running) {
      // Yangi yozuvning navbat ishi commit'dan keyin qo'shiladi: qisqa oraliqda u hali yo'q.
      if (Date.now() - r.startedAt.getTime() < backupTuning.interruptedAfterMs) {
        throw new AppError('BACKUP_ALREADY_RUNNING');
      }
      const job = await getQueue(QUEUES.backup).getJob(`backup-${r.id}`);
      const state = job ? await job.getState() : 'unknown';
      if (['waiting', 'active', 'delayed', 'prioritized', 'waiting-children'].includes(state)) {
        throw new AppError('BACKUP_ALREADY_RUNNING');
      }
      await tx.backupRun.update({
        where: { id: r.id },
        data: { status: 'FAILED', error: 'BACKUP_INTERRUPTED', finishedAt: new Date() },
      });
    }
    const r = await tx.backupRun.create({
      data: { kind: 'MANUAL', status: 'RUNNING', requestedById: actor.userId },
    });
    await writeAudit(tx, metaOf(actor), {
      action: 'backup.run',
      entityType: 'BackupRun',
      entityId: r.id,
      after: { kind: 'MANUAL' },
    });
    return r;
  });
  await getQueue(QUEUES.backup).add(
    'backup:run',
    { kind: 'MANUAL', runId: run.id, requestedById: actor.userId },
    {
      jobId: `backup-${run.id}`,
      attempts: 1,
      removeOnComplete: true,
      removeOnFail: { count: 100 },
    },
  );
  return { runId: run.id };
}

const toRun = (r: {
  id: string;
  kind: string;
  status: string;
  startedAt: Date;
  finishedAt: Date | null;
  requestedById: string | null;
  fileName: string | null;
  dbBytes: bigint | null;
  sha256: string | null;
  encrypted: boolean;
  remoteStatus: string;
  remoteKey: string | null;
  filesUploaded: number;
  filesSkipped: number;
  filesErrors: number;
  error: string | null;
}) => ({ ...r, dbBytes: r.dbBytes === null ? null : Number(r.dbBytes) });

export async function listBackups(q: { cursor?: string; limit: number }) {
  const rows = await prisma.backupRun.findMany({
    where: q.cursor ? { id: { lt: q.cursor } } : {},
    orderBy: { id: 'desc' },
    take: q.limit + 1,
  });
  const items = rows.slice(0, q.limit).map(toRun);
  return { items, nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null };
}

export interface BackupHealth {
  lastOk: Awaited<ReturnType<typeof prisma.backupRun.findFirst>>;
  lastRun: Awaited<ReturnType<typeof prisma.backupRun.findFirst>>;
  lastRemoteOkAt: Date | null;
  warnings: string[];
}

/** `warnings` (7.8.7) va `backup.*` tekshiruvlari uchun yagona manba. */
export async function backupHealth(now = new Date()): Promise<BackupHealth> {
  const [lastOk, lastRun, lastRemote] = await Promise.all([
    prisma.backupRun.findFirst({
      where: { status: 'OK', kind: { not: 'VERIFY' } },
      orderBy: { startedAt: 'desc' },
    }),
    prisma.backupRun.findFirst({
      where: { kind: { not: 'VERIFY' }, status: { not: 'RUNNING' } },
      orderBy: { startedAt: 'desc' },
    }),
    prisma.backupRun.findFirst({
      where: { remoteStatus: 'OK' },
      orderBy: { startedAt: 'desc' },
      select: { finishedAt: true, startedAt: true },
    }),
  ]);
  const remoteConfigured = !!getRemoteStore();
  const limit = freshLimitMs();
  const w: string[] = [];
  if (!backupConfig.enabled) w.push('BACKUP_DISABLED');
  if (!remoteConfigured) w.push('BACKUP_REMOTE_NOT_CONFIGURED');
  if (backupConfig.enabled && !lastOk) w.push('BACKUP_NEVER');
  if (lastOk && now.getTime() - (lastOk.finishedAt ?? lastOk.startedAt).getTime() > limit) {
    w.push('BACKUP_STALE');
  }
  const lastRemoteOkAt = lastRemote ? (lastRemote.finishedAt ?? lastRemote.startedAt) : null;
  if (
    remoteConfigured &&
    lastOk &&
    (lastOk.remoteStatus === 'FAILED' ||
      !lastRemoteOkAt ||
      now.getTime() - lastRemoteOkAt.getTime() > 3 * limit)
  ) {
    w.push('BACKUP_REMOTE_FAILED');
  }
  if (lastOk && lastOk.filesErrors > 0) w.push('BACKUP_FILES_ERRORS');
  return { lastOk, lastRun, lastRemoteOkAt, warnings: w };
}

async function listNames(dir: string): Promise<string[]> {
  return (await readdir(dir).catch(() => [] as string[])).filter((n) => parseBackupName(n)).sort();
}

export async function backupStatus() {
  const [h, running] = await Promise.all([backupHealth(), isBackupRunning()]);
  const root = backupConfig.localDir;
  const local = root ? await listNames(join(root, 'db')) : [];
  const pre = root ? await listNames(join(root, 'pre-restore')) : [];
  return {
    enabled: backupConfig.enabled,
    intervalMinutes: backupConfig.intervalMinutes,
    running,
    lastOk: h.lastOk
      ? {
          id: h.lastOk.id,
          finishedAt: h.lastOk.finishedAt,
          dbBytes: h.lastOk.dbBytes === null ? null : Number(h.lastOk.dbBytes),
          remoteStatus: h.lastOk.remoteStatus,
        }
      : null,
    lastRun: h.lastRun
      ? {
          id: h.lastRun.id,
          status: h.lastRun.status,
          error: h.lastRun.error,
          finishedAt: h.lastRun.finishedAt,
        }
      : null,
    remote: { configured: !!getRemoteStore(), encrypted: !!backupConfig.passphrase },
    localCount: local.length,
    preRestore: pre.reverse(),
    warnings: h.warnings,
  };
}

// --- Yuklab olish (7.8.8): bearer yoki imzolangan havola ---

const LINK_TTL_MS = 5 * 60_000;

function linkSig(payload: string): string {
  return createHmac('sha256', env.FILE_URL_SECRET).update(`backup:${payload}`).digest('base64url');
}

export async function createDownloadLink(
  actor: Actor,
  id: string,
): Promise<{ url: string; expiresAt: Date }> {
  await requireLocalFile(id);
  const exp = Date.now() + LINK_TTL_MS;
  const payload = `${id}.${exp}.${actor.userId}`;
  const t = `${Buffer.from(payload).toString('base64url')}.${linkSig(payload)}`;
  return { url: `/api/v1/backups/${id}/download?t=${t}`, expiresAt: new Date(exp) };
}

/** Imzoni tekshiradi: to'g'ri bo'lsa so'ragan xodim ID'si, aks holda `null`. */
export function verifyDownloadToken(id: string, t: string): string | null {
  const [p64, sig] = t.split('.');
  if (!p64 || !sig) return null;
  const payload = Buffer.from(p64, 'base64url').toString();
  const expected = Buffer.from(linkSig(payload));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  const [rid, exp, userId] = payload.split('.');
  if (rid !== id || !exp || Number(exp) < Date.now() || !userId) return null;
  return userId;
}

/**
 * Havola bilan yuklab olish: imzo va muddatdan tashqari (1) xodim hali faol va roli
 * `backup.download` beradi — havola berilgandan keyin bloklangan xodim yuklay olmaydi;
 * (2) havola **bir martalik** (Redis `SET NX`): URL logga yoki brauzer tarixiga tushsa ham
 * qayta ishlatilmaydi.
 */
export async function consumeDownloadToken(id: string, t: string): Promise<string | null> {
  const userId = verifyDownloadToken(id, t);
  if (!userId) return null;
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, isActive: true, deletedAt: true },
  });
  if (!u || !u.isActive || u.deletedAt || !permissionsOf(u.role).has('backup.download')) {
    return null;
  }
  const sig = t.slice(t.indexOf('.') + 1);
  const fresh = await redis.set(`backup:dl:${sig}`, '1', 'PX', LINK_TTL_MS + 60_000, 'NX');
  return fresh === 'OK' ? userId : null;
}

export async function requireLocalFile(id: string) {
  const r = await prisma.backupRun.findUnique({ where: { id } });
  if (!r || !r.fileName) throw new AppError('BACKUP_NOT_FOUND');
  const p = localPathOf(r.kind, r.fileName);
  if (!p || !existsSync(p)) throw new AppError('BACKUP_FILE_MISSING');
  return { run: r, path: p };
}

export async function openDownload(
  id: string,
  meta: { actorId: string; ip?: string | null; requestId?: string | null },
) {
  const { run, path } = await requireLocalFile(id);
  await writeAudit(prisma, meta, {
    action: 'backup.download',
    entityType: 'BackupRun',
    entityId: run.id,
    after: { fileName: run.fileName },
  });
  return { stream: createReadStream(path), fileName: run.fileName!, size: (await stat(path)).size };
}
