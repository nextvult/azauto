import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Worker } from 'bullmq';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import { startM7TestWorkers } from '../../../test/m7.js';
import { seedSales } from '../../../test/sales.js';
import { backupEnabled, backupFresh, backupRemote } from '../monitor/checks/backup.js';
import { backupConfig } from './backup.config.js';
import { scheduleBackup, processBackup } from './backup.jobs.js';
import {
  applyRetention,
  backupFileName,
  BACKUP_LOCK,
  backupStatus,
  backupTuning,
  remoteToDelete,
  runBackup,
} from './backup.service.js';
import { BackupCryptoError, decryptFile, sha256File } from './crypto.js';
import {
  parseDbUrl,
  pgRestoreList,
  withAdminClient,
  withDatabase,
  withDbClient,
} from './pgtools.js';
import { restoreBackup, RestoreError, verifyBackup } from './restore.js';
import { DirRemoteStore, setRemoteStore } from './s3.js';

/**
 * 7-modul: zaxira (7.8, 7.19 «Zaxira»). Xavfsizlik: `pg_dump` faqat test bazasi (`*_test`,
 * masalan `azauto_test`), tiklash faqat shu test yaratgan `<test bazasi>_tmp_*` bazalarga; fayllar
 * faqat `/tmp/azauto-m7-*` ichida.
 */

const testDb = parseDbUrl(env.DATABASE_URL).database;
if (!testDb.startsWith('azauto') || !testDb.endsWith('_test')) {
  throw new Error(`Zaxira testi faqat azauto*_test bazasida: ${testDb}`);
}
/**
 * Vaqtinchalik bazalar prefiksi test bazasi nomidan olinadi: parallel ishlayotgan boshqa test
 * to'plami (boshqa `TEST_DATABASE_URL`) bazalarini o'chirib yubormaslik uchun.
 */
const TMP_PREFIX = `${testDb}_tmp_`;
const TMP_LIKE = `${TMP_PREFIX.replace(/[\\_%]/g, (c) => `\\${c}`)}%`;

let workers: Worker[] = [];
let root = '';
const saved = { ...backupConfig };

beforeAll(async () => {
  workers = startM7TestWorkers();
  root = await mkdtemp('/tmp/azauto-m7-backup-');
});
afterAll(async () => {
  Object.assign(backupConfig, saved);
  setRemoteStore(undefined);
  await dropTmpDbs();
  await rm(root, { recursive: true, force: true });
  await Promise.all(workers.map((w) => w.close()));
});

let dir = '';
let remote: DirRemoteStore;
beforeEach(async () => {
  await seedSales();
  dir = join(root, randomUUID());
  await mkdir(join(dir, 'files'), { recursive: true });
  remote = new DirRemoteStore(join(dir, 'remote'));
  Object.assign(backupConfig, {
    enabled: true,
    localDir: join(dir, 'local'),
    filesDir: join(dir, 'files'),
    passphrase: 'test-parol-123',
    localKeep: 24,
    preRestoreKeep: 5,
    remoteKeepDays: 30,
    filesMaxMb: 1,
    databaseUrl: env.DATABASE_URL,
    storageDriver: 'local',
    lowPriority: true,
  });
  backupTuning.retryDelayMs = 5;
  setRemoteStore(null);
  // Tiklashni tekshirish uchun bazada faol admin bo'lsin (7.8.6/5).
  await createUser({ role: 'ADMIN' });
});
afterEach(async () => {
  await dropTmpDbs();
});

async function dropTmpDbs() {
  await withAdminClient(env.DATABASE_URL, async (c) => {
    const r = await c.query<{ datname: string }>(
      'SELECT datname FROM pg_database WHERE datname LIKE $1',
      [TMP_LIKE],
    );
    for (const { datname } of r.rows) {
      if (!datname.startsWith(TMP_PREFIX)) continue;
      await c.query(
        'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
        [datname],
      );
      await c.query(`DROP DATABASE IF EXISTS "${datname}"`);
    }
  });
}

async function tmpDb(): Promise<string> {
  const name = `${TMP_PREFIX}${randomUUID().slice(0, 8)}`;
  await withAdminClient(env.DATABASE_URL, (c) => c.query(`CREATE DATABASE "${name}"`));
  return withDatabase(env.DATABASE_URL, name);
}

async function dbExists(name: string): Promise<boolean> {
  return withAdminClient(env.DATABASE_URL, async (c) => {
    const r = await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    return r.rowCount === 1;
  });
}

async function listTmpDbs(): Promise<string[]> {
  return withAdminClient(env.DATABASE_URL, async (c) => {
    const r = await c.query<{ datname: string }>(
      'SELECT datname FROM pg_database WHERE datname LIKE $1 ORDER BY 1',
      [TMP_LIKE],
    );
    return r.rows.map((x) => x.datname);
  });
}

describe('zaxira: asosiy oqim', () => {
  it('dump hosil bo‘ladi, pg_restore --list o‘tadi, SHA-256; shifr ochilsa asl dump; noto‘g‘ri parol rad', async () => {
    const r = await runBackup({ kind: 'MANUAL' });
    expect(r).toMatchObject({ status: 'OK', error: null });
    expect(r.fileName).toMatch(/^azauto-manual-\d{8}-\d{6}\.dump\.enc$/);
    const run = await prisma.backupRun.findUniqueOrThrow({ where: { id: r.runId } });
    expect(run).toMatchObject({ status: 'OK', encrypted: true, remoteStatus: 'NOT_CONFIGURED' });
    expect(run.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(Number(run.dbBytes)).toBeGreaterThan(0);
    expect((await stat(r.path!)).mode & 0o777).toBe(0o600);
    // Shifrlangan fayl `pg_restore` uchun yaroqsiz, ochilgani yaroqli va SHA mos.
    expect(await pgRestoreList(r.path!)).toBe(false);
    const plain = join(dir, 'plain.dump');
    await decryptFile(r.path!, plain, 'test-parol-123');
    expect(await sha256File(plain)).toBe(run.sha256);
    expect(Number(run.dbBytes)).toBe((await stat(plain)).size);
    expect(await pgRestoreList(plain)).toBe(true);
    await expect(decryptFile(r.path!, join(dir, 'bad.dump'), 'boshqa')).rejects.toBeInstanceOf(
      BackupCryptoError,
    );
    expect(existsSync(join(dir, 'bad.dump'))).toBe(false);
    // Vaqtinchalik ochiq dump qolmaydi.
    expect(await readdir(join(backupConfig.localDir!, 'tmp'))).toEqual([]);
    // Yakuniy hodisa va tozalash jurnali.
    expect(await prisma.cleanupRun.count({ where: { key: '7.backup.retention' } })).toBe(1);
  });

  it('parolsiz: mahalliy ochiq nusxa, tashqi joyga yuborilmaydi (BACKUP_NO_PASSPHRASE)', async () => {
    backupConfig.passphrase = null;
    setRemoteStore(remote);
    const r = await runBackup({ kind: 'MANUAL' });
    expect(r.status).toBe('OK');
    expect(r.fileName).toMatch(/\.dump$/);
    expect(await pgRestoreList(r.path!)).toBe(true);
    const run = await prisma.backupRun.findUniqueOrThrow({ where: { id: r.runId } });
    expect(run).toMatchObject({
      remoteStatus: 'FAILED',
      error: 'BACKUP_NO_PASSPHRASE',
      encrypted: false,
    });
    expect(remote.puts).toBe(0);
  });

  it('ikki zaxira bir vaqtda: ikkinchisi BACKUP_ALREADY_RUNNING; API → 409', async () => {
    // Boshqa konteyner qulfni ushlab turibdi (alohida ulanish).
    const other = new pg.Client({ connectionString: env.DATABASE_URL });
    await other.connect();
    try {
      await other.query('SELECT pg_advisory_lock($1::bigint)', [BACKUP_LOCK]);
      await expect(runBackup({ kind: 'SCHEDULED' })).rejects.toMatchObject({
        code: 'BACKUP_ALREADY_RUNNING',
      });
      // Navbatdagi ish o'tkazib yuboriladi (xato emas).
      expect(
        await processBackup({ name: 'backup:run', data: { kind: 'SCHEDULED' } } as never),
      ).toEqual({ skipped: true });
      const a = await createAndLogin('ADMIN');
      const r = await api().post('/api/v1/backups/run').set(bearer(a.accessToken));
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('BACKUP_ALREADY_RUNNING');
    } finally {
      await other.end();
    }
    // Jarayon qulab qolgan zaxira (`RUNNING`, qulf yo'q, navbatda ishi yo'q) tugmani bloklamaydi.
    const a = await createAndLogin('ADMIN');
    const stuck = await prisma.backupRun.create({
      data: { kind: 'SCHEDULED', status: 'RUNNING', startedAt: new Date(Date.now() - 10 * 60_000) },
    });
    const fresh = await prisma.backupRun.create({ data: { kind: 'MANUAL', status: 'RUNNING' } });
    // Yangi (navbat ishi hali qo'shilmagan bo'lishi mumkin) yozuv — band.
    expect((await api().post('/api/v1/backups/run').set(bearer(a.accessToken))).status).toBe(409);
    await prisma.backupRun.update({
      where: { id: fresh.id },
      data: { startedAt: new Date(Date.now() - 10 * 60_000) },
    });
    await getQueue(QUEUES.backup).pause();
    try {
      const ok = await api().post('/api/v1/backups/run').set(bearer(a.accessToken));
      expect(ok.status).toBe(202);
      expect(await prisma.backupRun.findUniqueOrThrow({ where: { id: stuck.id } })).toMatchObject({
        status: 'FAILED',
        error: 'BACKUP_INTERRUPTED',
      });
      // Navbatda kutayotgan qo'lda zaxira bor — band.
      expect((await api().post('/api/v1/backups/run').set(bearer(a.accessToken))).status).toBe(409);
      await getQueue(QUEUES.backup).obliterate({ force: true });
    } finally {
      await getQueue(QUEUES.backup).resume();
    }
    await prisma.backupRun.deleteMany({});
    await prisma.auditLog.deleteMany({ where: { action: 'backup.run' } });
    // Parallel ikki API so'rovi: bittasi o'tadi.
    const [x, y] = await Promise.all([
      api().post('/api/v1/backups/run').set(bearer(a.accessToken)),
      api().post('/api/v1/backups/run').set(bearer(a.accessToken)),
    ]);
    expect([x.status, y.status].sort()).toEqual([202, 409]);
    expect(await prisma.backupRun.count({ where: { kind: 'MANUAL' } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'backup.run' } })).toBe(1);
    // Parallel ikki ish: bittasi bajariladi, ikkinchisi rad.
    await prisma.backupRun.deleteMany({});
    const res = await Promise.allSettled([
      runBackup({ kind: 'SCHEDULED' }),
      runBackup({ kind: 'SCHEDULED' }),
    ]);
    expect(res.filter((s) => s.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.backupRun.count()).toBe(1);
  });

  it('BACKUP_ENABLED=false: jadval yo‘q, backup.enabled WARN; qo‘lda run ishlaydi', async () => {
    backupConfig.enabled = false;
    await scheduleBackup();
    expect(await getQueue(QUEUES.backup).getJobSchedulers()).toEqual([]);
    expect(await backupEnabled.run({ now: new Date() } as never)).toMatchObject({
      status: 'WARN',
      code: 'BACKUP_DISABLED',
    });
    const a = await createAndLogin('ADMIN');
    const r = await api().post('/api/v1/backups/run').set(bearer(a.accessToken));
    expect(r.status).toBe(202);
    // Worker o'rnida: navbatdagi ishni bajarish.
    const job = (await getQueue(QUEUES.backup).getJob(`backup-${r.body.runId}`))!;
    expect(job.data).toMatchObject({ kind: 'MANUAL', runId: r.body.runId });
    const out = (await processBackup(job)) as { status: string };
    expect(out.status).toBe('OK');
    const st = await api().get('/api/v1/backups/status').set(bearer(a.accessToken));
    expect(st.body).toMatchObject({ enabled: false, running: false, localCount: 1 });
    expect(st.body.warnings).toEqual(
      expect.arrayContaining(['BACKUP_DISABLED', 'BACKUP_REMOTE_NOT_CONFIGURED']),
    );
    backupConfig.enabled = true;
    await scheduleBackup();
    expect(await getQueue(QUEUES.backup).getJobSchedulers()).toHaveLength(1);
    await getQueue(QUEUES.backup).removeJobScheduler('backup-scheduled');
  });
});

describe('zaxira: tashqi joy va saqlash', () => {
  it('tashqi joy xato: mahalliy qoladi, FAILED, backup.remote CRIT; keyingi ishda qayta yuboriladi', async () => {
    setRemoteStore(remote);
    remote.failPut = true;
    const r1 = await runBackup({ kind: 'SCHEDULED' });
    expect(r1.status).toBe('OK');
    expect(existsSync(r1.path!)).toBe(true);
    const run1 = await prisma.backupRun.findUniqueOrThrow({ where: { id: r1.runId } });
    expect(run1).toMatchObject({ remoteStatus: 'FAILED', error: 'BACKUP_UPLOAD_FAILED' });
    expect(remote.puts).toBe(backupTuning.uploadAttempts);
    expect(await backupRemote.run({ now: new Date() } as never)).toMatchObject({
      status: 'CRIT',
      code: 'BACKUP_REMOTE_FAILED',
    });
    remote.failPut = false;
    await new Promise((r) => setTimeout(r, 1100)); // fayl nomi soniyagacha
    const r2 = await runBackup({ kind: 'SCHEDULED' });
    const keys = (await remote.list('db/')).map((o) => o.key).sort();
    expect(keys).toEqual([`db/${r1.fileName}`, `db/${r2.fileName}`].sort());
    expect(
      (await prisma.backupRun.findUniqueOrThrow({ where: { id: r1.runId } })).remoteStatus,
    ).toBe('OK');
    expect(await remote.meta(`db/${r2.fileName}`)).toEqual({
      sha256: (await prisma.backupRun.findUniqueOrThrow({ where: { id: r2.runId } })).sha256,
    });
    expect(await backupRemote.run({ now: new Date() } as never)).toMatchObject({ status: 'OK' });
    expect(await backupFresh.run({ now: new Date() } as never)).toMatchObject({ status: 'OK' });
  });

  it('fayllar: faqat o‘zgarganlari; chegaradan katta va sticker-cache/ olinmaydi; shifrlangan', async () => {
    setRemoteStore(remote);
    const f = backupConfig.filesDir;
    await mkdir(join(f, 'media/sticker-cache'), { recursive: true });
    await mkdir(join(f, 'exports'), { recursive: true });
    await writeFile(join(f, 'media/a.jpg'), 'AAAA');
    await writeFile(join(f, 'media/b.jpg'), 'BBBB');
    await writeFile(join(f, 'media/sticker-cache/s.webp'), 'S');
    await writeFile(join(f, 'exports/e.csv'), 'E');
    await writeFile(join(f, 'media/big.bin'), Buffer.alloc(1024 * 1024 + 1));
    const r1 = await runBackup({ kind: 'SCHEDULED' });
    let run = await prisma.backupRun.findUniqueOrThrow({ where: { id: r1.runId } });
    expect(run).toMatchObject({ filesUploaded: 2, filesSkipped: 1, filesErrors: 0 });
    const files = (await remote.list('files/')).map((o) => o.key).sort();
    expect(files).toEqual(['files/media/a.jpg.enc', 'files/media/b.jpg.enc']);
    expect(
      (await readFile(join(remote.root, 'files/media/a.jpg.enc'))).includes(Buffer.from('AAAA')),
    ).toBe(false);
    // Faqat o'zgargan fayl qayta yuboriladi.
    await writeFile(join(f, 'media/b.jpg'), 'BBBB2');
    const later = new Date(Date.now() + 5000);
    await utimes(join(f, 'media/b.jpg'), later, later);
    await new Promise((r) => setTimeout(r, 1100));
    const r2 = await runBackup({ kind: 'SCHEDULED' });
    run = await prisma.backupRun.findUniqueOrThrow({ where: { id: r2.runId } });
    expect(run.filesUploaded).toBe(1);
    // Fayllarni tiklash: shifr ochiladi, mavjud fayl ustiga yozilmaydi.
    const { restoreFiles } = await import('./restore.js');
    const to = join(dir, 'restored');
    await mkdir(join(to, 'media'), { recursive: true });
    await writeFile(join(to, 'media/a.jpg'), 'MAVJUD');
    expect(await restoreFiles({ to })).toEqual({ restored: 1, skipped: 1 });
    expect(await readFile(join(to, 'media/b.jpg'), 'utf8')).toBe('BBBB2');
    expect(await readFile(join(to, 'media/a.jpg'), 'utf8')).toBe('MAVJUD');
  });

  it('saqlash: 30 mahalliydan 24 tasi; tashqi joyda 2 kundan eskisidan har kunning birinchisi, files/ tegilmaydi', async () => {
    const db = join(backupConfig.localDir!, 'db');
    await mkdir(db, { recursive: true });
    const base = Date.UTC(2026, 11, 1, 0, 0, 0);
    for (let i = 0; i < 30; i += 1) {
      await writeFile(
        join(db, backupFileName('SCHEDULED', new Date(base + i * 3600_000), true)),
        'x',
      );
    }
    await writeFile(join(db, 'boshqa-fayl.txt'), 'x');
    await applyRetention(null);
    const left = (await readdir(db)).filter((n) => n.startsWith('azauto-')).sort();
    expect(left).toHaveLength(24);
    expect(left[0]).toBe(backupFileName('SCHEDULED', new Date(base + 6 * 3600_000), true));
    expect(existsSync(join(db, 'boshqa-fayl.txt'))).toBe(true);

    // Tashqi joy qoidasi (Toshkent vaqti bo'yicha kun).
    const now = new Date('2026-12-16T12:00:00Z');
    const k = (iso: string, kind: 'SCHEDULED' | 'PRE_RESTORE' = 'SCHEDULED') =>
      `db/${backupFileName(kind, new Date(iso), true)}`;
    const keys = [
      k('2026-12-15T10:00:00Z'), // 2 kun ichida — qoladi
      k('2026-12-15T11:00:00Z'),
      k('2026-12-10T04:00:00Z'), // kunning birinchisi — qoladi
      k('2026-12-10T05:00:00Z'), // o'chadi
      k('2026-12-10T06:00:00Z', 'PRE_RESTORE'), // PRE_* qoladi
      k('2026-11-01T04:00:00Z'), // 30 kundan eski — o'chadi
    ];
    expect(remoteToDelete(keys, now, 'Asia/Tashkent', 30).sort()).toEqual(
      [keys[3], keys[5]].sort(),
    );
    // Haqiqiy tashqi joyda `files/` ga tegilmaydi.
    setRemoteStore(remote);
    for (const key of keys) {
      await mkdir(join(remote.root, 'db'), { recursive: true });
      await writeFile(join(remote.root, key), 'x');
    }
    await mkdir(join(remote.root, 'files/media'), { recursive: true });
    await writeFile(join(remote.root, 'files/media/old.jpg.enc'), 'x');
    await utimes(
      join(remote.root, 'files/media/old.jpg.enc'),
      new Date('2020-01-01'),
      new Date('2020-01-01'),
    );
    expect(await applyRetention(remote, now)).toBe(2);
    expect(existsSync(join(remote.root, 'files/media/old.jpg.enc'))).toBe(true);
  });
});

describe('zaxira: tiklash va tekshirish', () => {
  it('backup:verify oxirgi dumpni vaqtinchalik bazada tiklaydi va bazani o‘chiradi', async () => {
    await runBackup({ kind: 'MANUAL' });
    const name = `${TMP_PREFIX}verify_${randomUUID().slice(0, 6)}`;
    const v = await verifyBackup({ tempDbName: name });
    expect(v).toMatchObject({ status: 'OK', error: null });
    expect(await dbExists(name)).toBe(false);
    expect(await prisma.backupRun.findUniqueOrThrow({ where: { id: v.runId } })).toMatchObject({
      kind: 'VERIFY',
      status: 'OK',
    });
    // CREATE DATABASE butun serverda checkpoint chaqiradi: serverda boshqa bazalar
    // ko'p bo'lsa (parallel agentlar, perf bazalari) u 30–40 s turishi mumkin.
    // Test to'g'rilikni tekshiradi, tezlikni emas.
  }, 120_000);

  it('buzilgan dump rad etiladi, joriy baza tegilmaydi; PRE_RESTORE bo‘lmasa tiklanmaydi', async () => {
    const target = await tmpDb();
    const targetName = parseDbUrl(target).database;
    const bad = join(dir, 'azauto-manual-20261201-000000.dump');
    await writeFile(bad, 'bu dump emas');
    await expect(restoreBackup({ ref: bad, databaseUrl: target })).rejects.toMatchObject({
      code: 'BACKUP_INVALID',
    });
    // Shifrlangan nusxaning bir bayti buzilsa — shifr ochilmaydi.
    const r = await runBackup({ kind: 'MANUAL' });
    const buf = await readFile(r.path!);
    buf[buf.length - 40] = buf[buf.length - 40]! ^ 0xff;
    const broken = join(dir, r.fileName!);
    await writeFile(broken, buf);
    await expect(restoreBackup({ ref: broken, databaseUrl: target })).rejects.toMatchObject({
      code: 'BACKUP_DECRYPT_FAILED',
    });
    expect(await listTmpDbs()).toEqual([targetName]);
    // PRE_RESTORE olinmasa (qulf band) — tiklash bajarilmaydi.
    const other = new pg.Client({ connectionString: env.DATABASE_URL });
    await other.connect();
    try {
      await other.query('SELECT pg_advisory_lock($1::bigint)', [BACKUP_LOCK]);
      const e = await restoreBackup({ ref: r.path!, databaseUrl: target }).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(RestoreError);
      expect((e as RestoreError).code).toBe('RESTORE_PRE_BACKUP_FAILED');
    } finally {
      await other.end();
    }
    expect(await listTmpDbs()).toEqual([targetName]);
  });

  it('muvaffaqiyatli tiklash: oldin PRE_RESTORE, eski baza _old_ bilan qoladi, yangi bazada ma’lumot', async () => {
    const r = await runBackup({ kind: 'MANUAL' });
    const users = await prisma.user.count();
    const target = await tmpDb();
    const name = parseDbUrl(target).database;
    // Joriy (nishon) bazaga belgi: tiklashdan keyin u `_old_` da qolishi kerak.
    await withDbClient(target, (c) =>
      c.query('CREATE TABLE belgi (x int); INSERT INTO belgi VALUES (7)'),
    );
    const res = await restoreBackup({ ref: r.path!, databaseUrl: target });
    expect(res.dryRun).toBe(false);
    expect(res.oldDb).toMatch(new RegExp(`^${name}_old_\\d{14}$`));
    expect(res.preRestore).toMatch(/^azauto-pre_restore-/);
    expect(existsSync(join(backupConfig.localDir!, 'pre-restore', res.preRestore!))).toBe(true);
    const n = await withDbClient(
      target,
      async (c) => (await c.query<{ n: string }>('SELECT count(*)::text n FROM "User"')).rows[0]!.n,
    );
    expect(Number(n)).toBe(users);
    const old = await withDbClient(
      withDatabase(target, res.oldDb!),
      async (c) => (await c.query<{ x: number }>('SELECT x FROM belgi')).rows[0]!.x,
    );
    expect(old).toBe(7);
    // Quruq sinov: hech narsa almashtirilmaydi, vaqtinchalik baza o'chadi.
    const before = await listTmpDbs();
    const dry = await restoreBackup({ ref: r.path!, databaseUrl: target, dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(await listTmpDbs()).toEqual(before);
  });
});

describe('zaxira: API', () => {
  it('backup.download yo‘q → 403; yuklab olish auditga yoziladi; imzolangan havola', async () => {
    const r = await runBackup({ kind: 'MANUAL' });
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    for (const req of [
      api().get(`/api/v1/backups/${r.runId}/download`),
      api().post(`/api/v1/backups/${r.runId}/download-link`),
      api().get('/api/v1/backups'),
      api().get('/api/v1/backups/status'),
      api().post('/api/v1/backups/run'),
    ]) {
      expect((await req.set(bearer(op.accessToken))).status).toBe(403);
    }
    expect((await api().get(`/api/v1/backups/${r.runId}/download`)).status).toBe(401);
    expect(
      (await api().get('/api/v1/backups/xyz/download').set(bearer(a.accessToken))).status,
    ).toBe(400);
    expect((await api().get('/api/v1/backups?limit=1000').set(bearer(a.accessToken))).status).toBe(
      400,
    );
    expect(
      (await api().get(`/api/v1/backups/${randomUUID()}/download`).set(bearer(a.accessToken)))
        .status,
    ).toBe(404);

    const d = await api()
      .get(`/api/v1/backups/${r.runId}/download`)
      .set(bearer(a.accessToken))
      .buffer(true);
    expect(d.status).toBe(200);
    expect(d.headers['content-disposition']).toContain(r.fileName!);
    expect((d.body as Buffer).equals(await readFile(r.path!))).toBe(true);
    expect(
      await prisma.auditLog.count({
        where: { action: 'backup.download', entityId: r.runId, actorId: a.user.id },
      }),
    ).toBe(1);

    const link = await api()
      .post(`/api/v1/backups/${r.runId}/download-link`)
      .set(bearer(a.accessToken));
    expect(link.status).toBe(200);
    const viaLink = await api().get(link.body.url).buffer(true);
    expect(viaLink.status).toBe(200);
    expect(
      await prisma.auditLog.count({ where: { action: 'backup.download', entityId: r.runId } }),
    ).toBe(2);
    // Havola bir martalik: ikkinchi marta 403.
    expect((await api().get(link.body.url)).status).toBe(403);
    // Havola berilgandan keyin bloklangan xodim yuklay olmaydi.
    const link2 = await api()
      .post(`/api/v1/backups/${r.runId}/download-link`)
      .set(bearer(a.accessToken));
    await prisma.user.update({ where: { id: a.user.id }, data: { isActive: false } });
    expect((await api().get(link2.body.url)).status).toBe(403);
    await prisma.user.update({ where: { id: a.user.id }, data: { isActive: true } });
    expect((await api().get(link2.body.url).buffer(true)).status).toBe(200);
    // Buzilgan imzo va boshqa nusxa uchun havola ishlamaydi.
    expect(
      (await api().get(link.body.url.replace(/.$/, (c: string) => (c === 'A' ? 'B' : 'A')))).status,
    ).toBe(403);
    const r2 = await runBackup({ kind: 'SCHEDULED' }).catch(() => null);
    if (r2) {
      const t = new URL(link.body.url, 'http://x').searchParams.get('t')!;
      expect((await api().get(`/api/v1/backups/${r2.runId}/download?t=${t}`)).status).toBe(403);
    }

    const list = await api().get('/api/v1/backups?limit=1').set(bearer(a.accessToken));
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(typeof list.body.items[0].dbBytes).toBe('number');
    const status = await backupStatus();
    expect(status.lastOk).not.toBeNull();
  });
});

describe('zaxira: pg buyruqlari ulanishi', () => {
  it('URL’dagi sslmode PGSSLMODE bo‘lib o‘tadi, parol buyruq qatoriga tushmaydi', () => {
    const t = parseDbUrl('postgresql://u:p%40ss@db.example:6543/crm?sslmode=require&schema=public');
    expect(t).toEqual({
      host: 'db.example',
      port: '6543',
      user: 'u',
      password: 'p@ss',
      database: 'crm',
      ssl: { PGSSLMODE: 'require' },
    });
  });
});
