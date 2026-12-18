import { existsSync } from 'node:fs';
import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { backupConfig } from './backup.config.js';
import { parseBackupName, runBackup } from './backup.service.js';
import { decryptFile, isEncryptedFile, sha256File } from './crypto.js';
import {
  ident,
  parseDbUrl,
  pgRestore,
  pgRestoreList,
  withAdminClient,
  withDatabase,
  withDbClient,
} from './pgtools.js';
import { getRemoteStore } from './s3.js';

/**
 * Tiklash (7.8.6): faqat serverda, buyruq bilan. Mavjud baza o'chirilmaydi: yangi bazaga
 * tiklanadi, tekshiriladi, keyin nomlar almashtiriladi (eski baza `_old_` bilan qoladi).
 */

export class RestoreError extends Error {
  constructor(
    readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'RestoreError';
  }
}

const stamp = (d = new Date()) => d.toISOString().replace(/[-:T]/g, '').slice(0, 14);

function tmpDir(): string {
  if (!backupConfig.localDir) throw new RestoreError('BACKUP_LOCAL_DIR_MISSING');
  return join(backupConfig.localDir, 'tmp');
}

export interface BackupRef {
  source: 'LOCAL' | 'REMOTE';
  ref: string;
  name: string;
  at: Date | null;
  size?: number;
}

/** `pnpm backup:list`: mahalliy va tashqi nusxalar. */
export async function listAllBackups(): Promise<BackupRef[]> {
  const out: BackupRef[] = [];
  if (backupConfig.localDir) {
    for (const d of ['db', 'pre-restore']) {
      const dir = join(backupConfig.localDir, d);
      for (const n of await readdir(dir).catch(() => [] as string[])) {
        const p = parseBackupName(n);
        if (!p) continue;
        out.push({
          source: 'LOCAL',
          ref: join(dir, n),
          name: n,
          at: p.at,
          size: (await stat(join(dir, n))).size,
        });
      }
    }
  }
  const remote = getRemoteStore();
  if (remote) {
    for (const o of await remote.list('db/').catch(() => [])) {
      const name = o.key.slice(o.key.lastIndexOf('/') + 1);
      out.push({
        source: 'REMOTE',
        ref: o.key,
        name,
        at: parseBackupName(name)?.at ?? null,
        size: o.size,
      });
    }
  }
  return out.sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0));
}

/**
 * Faylni tayyorlash: tashqi bo'lsa yuklab olinadi, shifri ochiladi, SHA-256 (bazada yozuvi bo'lsa)
 * solishtiriladi, `pg_restore --list` tekshiriladi. Natija — vaqtinchalik ochiq dump yo'li.
 */
export async function prepareDump(
  ref: string,
  log: (s: string) => void = () => undefined,
): Promise<string> {
  const tmp = tmpDir();
  await mkdir(tmp, { recursive: true, mode: 0o700 });
  let src = ref;
  const cleanup: string[] = [];
  if (!existsSync(ref)) {
    const remote = getRemoteStore();
    if (!remote) throw new RestoreError('BACKUP_NOT_FOUND', `Fayl topilmadi: ${ref}`);
    src = join(tmp, `dl-${stamp()}-${ref.replace(/[^A-Za-z0-9_.-]/g, '_')}`);
    log(`Yuklab olinmoqda: ${ref}`);
    await remote.get(ref, src).catch(() => {
      throw new RestoreError('BACKUP_NOT_FOUND', `Tashqi joyda topilmadi: ${ref}`);
    });
    cleanup.push(src);
  }
  let plain = src;
  try {
    if (await isEncryptedFile(src)) {
      if (!backupConfig.passphrase) throw new RestoreError('BACKUP_NO_PASSPHRASE');
      plain = join(tmp, `plain-${stamp()}-${Math.random().toString(36).slice(2)}.dump`);
      log('Shifr ochilmoqda');
      try {
        await decryptFile(src, plain, backupConfig.passphrase);
      } catch {
        throw new RestoreError('BACKUP_DECRYPT_FAILED');
      }
    }
    const name = ref.slice(Math.max(ref.lastIndexOf('/'), ref.lastIndexOf('\\')) + 1);
    const run = await prisma.backupRun
      .findFirst({ where: { fileName: name }, select: { sha256: true } })
      .catch(() => null);
    if (run?.sha256) {
      const sha = await sha256File(plain);
      if (sha !== run.sha256) throw new RestoreError('BACKUP_CHECKSUM_MISMATCH');
    }
    if (!(await pgRestoreList(plain))) throw new RestoreError('BACKUP_INVALID');
    return plain;
  } catch (err) {
    if (plain !== src) await rm(plain, { force: true });
    throw err;
  } finally {
    for (const f of cleanup) await rm(f, { force: true });
  }
}

/** 7.8.6/5: `_prisma_migrations` bor, faol ADMIN bor, asosiy jadvallarda qator bor. */
export async function validateRestored(dbUrl: string): Promise<void> {
  await withDbClient(dbUrl, async (c) => {
    const mig = await c
      .query<{ n: string }>('SELECT count(*)::text AS n FROM "_prisma_migrations"')
      .catch(() => null);
    if (!mig || Number(mig.rows[0]?.n) === 0) throw new RestoreError('RESTORE_NO_MIGRATIONS');
    const admin = await c.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM "User" WHERE role = 'ADMIN' AND "isActive" AND "deletedAt" IS NULL`,
    );
    if (Number(admin.rows[0]?.n) === 0) throw new RestoreError('RESTORE_NO_ADMIN');
    const setting = await c.query<{ n: string }>('SELECT count(*)::text AS n FROM "Setting"');
    const users = await c.query<{ n: string }>('SELECT count(*)::text AS n FROM "User"');
    if (Number(users.rows[0]?.n) === 0 || setting.rows.length === 0) {
      throw new RestoreError('RESTORE_EMPTY');
    }
  });
}

async function createAndRestore(baseUrl: string, newDb: string, plain: string): Promise<string> {
  await withAdminClient(baseUrl, (c) => c.query(`CREATE DATABASE ${ident(newDb)}`));
  const url = withDatabase(baseUrl, newDb);
  try {
    await pgRestore(url, plain, 4);
  } catch (err) {
    await dropDb(baseUrl, newDb);
    throw new RestoreError('RESTORE_FAILED', err instanceof Error ? err.message : String(err));
  }
  return url;
}

export async function dropDb(baseUrl: string, db: string): Promise<void> {
  await withAdminClient(baseUrl, async (c) => {
    await c.query(
      'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
      [db],
    );
    await c.query(`DROP DATABASE IF EXISTS ${ident(db)}`);
  });
}

async function otherConnections(dbUrl: string): Promise<number> {
  const db = parseDbUrl(dbUrl).database;
  return withAdminClient(dbUrl, async (c) => {
    const r = await c.query<{ n: string }>(
      'SELECT count(*)::text AS n FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
      [db],
    );
    return Number(r.rows[0]?.n ?? 0);
  });
}

/** Tiklashdan keyin kesh kalitlari (7.8.6/8). */
export async function clearCaches(): Promise<number> {
  let n = 0;
  for (const pattern of ['sess:*', 'settings:*', 'an:*', 'dash:*']) {
    let cursor = '0';
    do {
      const [next, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 500);
      cursor = next;
      if (keys.length) n += await redis.del(...keys);
    } while (cursor !== '0');
  }
  return n;
}

export interface RestoreOptions {
  ref: string;
  dryRun?: boolean;
  skipPre?: boolean;
  force?: boolean;
  /** Tiklanadigan (almashtiriladigan) baza; standart `backupConfig.databaseUrl`. */
  databaseUrl?: string;
  /** Oldindan zaxiradan keyin (masalan CLI'da Prisma ulanishini yopish uchun). */
  beforeSwap?: () => Promise<void>;
  log?: (s: string) => void;
}

export interface RestoreResult {
  dryRun: boolean;
  restoredDb: string;
  oldDb: string | null;
  preRestore: string | null;
}

export async function restoreBackup(o: RestoreOptions): Promise<RestoreResult> {
  const log = o.log ?? (() => undefined);
  const baseUrl = o.databaseUrl ?? backupConfig.databaseUrl;
  const db = parseDbUrl(baseUrl).database;
  ident(db);
  // 1. Fayl.
  const plain = await prepareDump(o.ref, log);
  const ts = stamp();
  const newDb = `${db}_restore_${ts}`;
  try {
    // 2. Boshqa ulanishlar.
    if (!o.dryRun && !o.force && (await otherConnections(baseUrl)) > 0) {
      throw new RestoreError('RESTORE_DB_IN_USE', "API va worker'ni to'xtating (yoki --force)");
    }
    // 3. Joriy holat zaxirasi.
    let pre: string | null = null;
    if (!o.dryRun && !o.skipPre) {
      log('Joriy holat zaxirasi (PRE_RESTORE)');
      const r = await runBackup({ kind: 'PRE_RESTORE', databaseUrl: baseUrl }).catch(() => null);
      if (!r || r.status !== 'OK')
        throw new RestoreError('RESTORE_PRE_BACKUP_FAILED', r?.error ?? undefined);
      pre = r.fileName;
    }
    // 4. Yangi baza.
    log(`Yangi bazaga tiklanmoqda: ${newDb}`);
    const newUrl = await createAndRestore(baseUrl, newDb, plain);
    // 5. Tekshiruv.
    try {
      await validateRestored(newUrl);
    } catch (err) {
      await dropDb(baseUrl, newDb);
      throw err;
    }
    if (o.dryRun) {
      await dropDb(baseUrl, newDb);
      log("Quruq sinov muvaffaqiyatli, yangi baza o'chirildi");
      return { dryRun: true, restoredDb: newDb, oldDb: null, preRestore: null };
    }
    // 6. Almashtirish.
    await o.beforeSwap?.();
    const oldDb = `${db}_old_${ts}`;
    await withAdminClient(baseUrl, async (c) => {
      await c.query(
        'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
        [db],
      );
      await c.query(`ALTER DATABASE ${ident(db)} RENAME TO ${ident(oldDb)}`);
      try {
        await c.query(`ALTER DATABASE ${ident(newDb)} RENAME TO ${ident(db)}`);
      } catch (err) {
        await c.query(`ALTER DATABASE ${ident(oldDb)} RENAME TO ${ident(db)}`);
        throw err;
      }
    });
    log(`Tiklandi. Eski baza: ${oldDb}`);
    await clearCaches().catch(() => 0);
    return { dryRun: false, restoredDb: db, oldDb, preRestore: pre };
  } finally {
    await rm(plain, { force: true });
  }
}

/**
 * `pnpm backup:verify [ref]` (7.8.6): oxirgi (yoki berilgan) dumpni vaqtinchalik bazaga tiklab,
 * tekshirib, bazani o'chiradi. Natija `BackupRun(kind = VERIFY)`.
 */
export async function verifyBackup(
  o: {
    ref?: string;
    tempDbName?: string;
    log?: (s: string) => void;
  } = {},
): Promise<{ runId: string; status: 'OK' | 'FAILED'; error: string | null }> {
  const run = await prisma.backupRun.create({ data: { kind: 'VERIFY', status: 'RUNNING' } });
  const baseUrl = backupConfig.databaseUrl;
  const tempDb = o.tempDbName ?? `${parseDbUrl(baseUrl).database}_verify_${stamp()}`;
  let plain: string | null = null;
  try {
    let ref = o.ref;
    if (!ref) {
      const last = (await listAllBackups()).find((b) => b.source === 'LOCAL');
      if (!last) throw new RestoreError('BACKUP_NEVER');
      ref = last.ref;
    }
    plain = await prepareDump(ref, o.log);
    const url = await createAndRestore(baseUrl, tempDb, plain);
    try {
      await validateRestored(url);
    } finally {
      await dropDb(baseUrl, tempDb);
    }
    await prisma.backupRun.update({
      where: { id: run.id },
      data: { status: 'OK', finishedAt: new Date(), fileName: ref.slice(ref.lastIndexOf('/') + 1) },
    });
    return { runId: run.id, status: 'OK', error: null };
  } catch (err) {
    const code = err instanceof RestoreError ? err.code : 'VERIFY_FAILED';
    await prisma.backupRun.update({
      where: { id: run.id },
      data: { status: 'FAILED', finishedAt: new Date(), error: code },
    });
    return { runId: run.id, status: 'FAILED', error: code };
  } finally {
    if (plain) await rm(plain, { force: true });
  }
}

/** `pnpm backup:restore-files --to <papka> [--prefix media/]`: mavjud fayl ustiga yozilmaydi. */
export async function restoreFiles(o: {
  to: string;
  prefix?: string;
  log?: (s: string) => void;
}): Promise<{ restored: number; skipped: number }> {
  const remote = getRemoteStore();
  if (!remote) throw new RestoreError('BACKUP_REMOTE_NOT_CONFIGURED');
  if (!backupConfig.passphrase) throw new RestoreError('BACKUP_NO_PASSPHRASE');
  const objs = await remote.list(`files/${o.prefix ?? ''}`);
  const tmp = join(tmpDir(), `rf-${stamp()}.enc`);
  await mkdir(dirname(tmp), { recursive: true });
  const keys = new Map<string, Buffer>();
  const r = { restored: 0, skipped: 0 };
  for (const obj of objs) {
    if (!obj.key.endsWith('.enc')) continue;
    const rel = obj.key.slice('files/'.length, -'.enc'.length);
    if (rel.split('/').includes('..')) continue;
    const dest = join(o.to, rel);
    if (existsSync(dest)) {
      r.skipped += 1;
      continue;
    }
    await remote.get(obj.key, tmp);
    await mkdir(dirname(dest), { recursive: true });
    await decryptFile(tmp, dest, backupConfig.passphrase, keys);
    r.restored += 1;
  }
  await rm(tmp, { force: true });
  return r;
}
