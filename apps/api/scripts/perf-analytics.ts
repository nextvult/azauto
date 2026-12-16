/**
 * 7-modul tezlik mezonlari (7.19 «Tezlik»): 100 000 mijoz, 500 000 murojaat, 2 000 000 xabar,
 * 300 000 buyurtma, 2 yillik. Oddiy test to'plamiga kirmaydi (uzoq).
 *
 *   pnpm --filter @azauto/api perf:analytics
 *   PERF_RESEED=1 pnpm --filter @azauto/api perf:analytics
 *   PERF_IMPORT_APPLY=1 …   — 100 000 qatorli importning APPLY bosqichini ham o'lchash (uzoq)
 *   NODE_OPTIONS='--expose-gc --max-old-space-size=384' …  — worker heap chegarasi bilan import RSS
 *     (worker `scripts/worker.mjs` orqali shu chegarada ishlaydi: `WORKER_MAX_OLD_SPACE_MB`, 384)
 *   PERF_ONLY=import …      — faqat import/eksport o'lchovi
 *
 * Alohida baza (`azauto_perf_m7`) va alohida Redis bazasi (`PERF_REDIS_DB`, standart 9):
 * dev/test bazalariga tegmaydi. Zaxira o'lchovi faqat shu bazani `/tmp/azauto-m7-perf-*` ga yozadi.
 */
import { execFileSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DB = 'azauto_perf_m7';
const DATABASE_URL = `postgresql://postgres:1@localhost:5432/${DB}`;
const REDIS_DB = process.env.PERF_REDIS_DB ?? '9';
const CLIENTS = 100_000;
const DEALS = 500_000;
const MESSAGES = 2_000_000;
const ORDERS = 300_000;
const DAYS = 730;
const STAFF = 20;
const RUNS = 30;

const tmpRoot = await mkdtemp('/tmp/azauto-m7-perf-');

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL: `redis://localhost:6379/${REDIS_DB}`,
  NODE_ENV: 'development',
  LOG_LEVEL: process.env.PERF_LOG_LEVEL ?? 'silent',
  JWT_ACCESS_SECRET: 'perf-access-secret-that-is-long-enough-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  FILES_DIR: join(tmpRoot, 'files'),
  FILE_URL_SECRET: 'perf-file-url-secret-that-is-long-enough-0123456789',
  VAPID_PUBLIC_KEY:
    'BEXgQ3z1eiNYQalKhSehUxnN5rbFCcNglTN851-hj0XUT9obaribNg4bAHOMmvE6wqUycQKhPuTkTr1OCA9VAP4',
  VAPID_PRIVATE_KEY: 'KfArqM85ozbuD9NT7mEuDBCwgNBc5ew08JXONJLEQ1o',
  VAPID_SUBJECT: 'mailto:perf@example.com',
  BACKUP_ENABLED: 'false',
  BACKUP_LOCAL_DIR: join(tmpRoot, 'backup'),
});

async function ensureDatabase(): Promise<boolean> {
  const c = new pg.Client({ connectionString: ADMIN_URL });
  await c.connect();
  const r = await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB]);
  if (!r.rowCount) await c.query(`CREATE DATABASE ${DB}`);
  await c.end();
  if (!r.rowCount) {
    const d = new pg.Client({ connectionString: DATABASE_URL });
    await d.connect();
    await d.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    await d.end();
  }
  return !r.rowCount;
}

function migrate() {
  execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL },
    stdio: 'pipe',
  });
}

async function seed() {
  const { prisma } = await import('../src/lib/prisma.js');
  const { ensureDefaultStages } = await import('../src/modules/pipeline/pipeline.service.js');
  const { ensureDefaultWarehouse } = await import('../src/modules/sales/catalog.service.js');
  const { hashPassword } = await import('../src/lib/password.js');
  console.log(
    `Seed: ${CLIENTS} mijoz, ${DEALS} murojaat, ${MESSAGES} xabar, ${ORDERS} buyurtma, ${DAYS} kun…`,
  );
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(`TRUNCATE "OrderPayment", "OrderItem", "Order", "Message",
    "ClientEvent", "Deal", "ClientPhone", "Client", "Session", "User", "PipelineStage", "Task",
    "AnDealDay", "AnOrderDay", "AnPaymentDay", "AnFirstResponse", "AnDirty", "AnState",
    "Warehouse", "DataJob" RESTART IDENTITY CASCADE`);
  await ensureDefaultStages();
  const wh = await ensureDefaultWarehouse();
  const hash = await hashPassword('perf-password');
  await prisma.user.create({
    data: { login: 'perfadmin', name: 'Admin', role: 'ADMIN', passwordHash: hash },
  });
  const ops: string[] = [];
  for (let i = 0; i < STAFF; i++) {
    const role = i < STAFF - 2 ? 'OPERATOR' : 'WHOLESALE_MANAGER';
    ops.push(
      (
        await prisma.user.create({
          data: { login: `perfop${i}`, name: `Xodim ${i}`, role, passwordHash: hash },
        })
      ).id,
    );
  }
  const stages = await prisma.pipelineStage.findMany({
    where: { segment: 'RETAIL', isDeleted: false },
    select: { id: true },
  });
  const sid = stages.map((s) => s.id);
  // Mijozlar: 90% dona, telefon `+99890xxxxxxx`.
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Client" (id, number, segment, name, "ownerId", "sourceCode", "searchText",
       "lastMessageAt", "updatedAt")
     SELECT gen_random_uuid(), i,
       (CASE WHEN i % 10 = 0 THEN 'WHOLESALE' ELSE 'RETAIL' END)::"Segment",
       'Mijoz ' || i, ($1::uuid[])[1 + (i % ${STAFF - 2})],
       (ARRAY['instagram','telegram','olx','sayt',NULL])[1 + (i % 5)],
       'mijoz ' || i || ' 99890' || lpad(i::text, 7, '0'),
       now() - (i % 1000) * interval '1 hour', now()
     FROM generate_series(1, ${CLIENTS}) i`,
    ops,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Client"', 'number'), ${CLIENTS})`,
  );
  await prisma.$executeRawUnsafe(
    `INSERT INTO "ClientPhone" (id, "clientId", segment, raw, e164, key, "isPrimary")
     SELECT gen_random_uuid(), id, segment, '+99890' || lpad(number::text, 7, '0'),
       '+99890' || lpad(number::text, 7, '0'), '90' || lpad(number::text, 7, '0'), true
     FROM "Client"`,
  );
  // Murojaatlar: har mijozga 5 ta; oxirgisi faol (OPEN/UNSORTED/SPAM), qolgani yopiq.
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Deal" (id, number, "clientId", segment, status, "stageId", "lostReasonCode",
       "closedAt", "createdAt", "updatedAt", "lastActivityAt")
     SELECT gen_random_uuid(), g.i, c.id, c.segment,
       (CASE WHEN g.i > ${DEALS - CLIENTS} THEN
          (ARRAY['OPEN','OPEN','OPEN','UNSORTED','SPAM'])[1 + g.i % 5]
        ELSE (ARRAY['WON','LOST','WON','LOST','LOST'])[1 + g.i % 5] END)::"DealStatus",
       CASE WHEN g.i > ${DEALS - CLIENTS} AND g.i % 5 < 3 THEN ($1::uuid[])[1 + g.i % ${sid.length}] END,
       CASE WHEN g.i <= ${DEALS - CLIENTS} AND g.i % 5 IN (1, 3, 4)
         THEN (ARRAY['NO_ANSWER','PRICE','MERGED','NO_ANSWER'])[1 + g.i % 4] END,
       CASE WHEN g.i <= ${DEALS - CLIENTS} THEN t.at + interval '2 days' END,
       t.at, now(), t.at
     FROM generate_series(1, ${DEALS}) g(i)
     JOIN "Client" c ON c.number = 1 + (g.i - 1) % ${CLIENTS}
     CROSS JOIN LATERAL (SELECT now() - ((g.i::bigint * 7919) % (${DAYS} * 1440)) * interval '1 minute' AS at) t`,
    sid,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Deal"', 'number'), ${DEALS})`,
  );
  // Xabarlar: 45% kiruvchi, 45% xodim javobi, 5% qo'ng'iroq, 5% ichki izoh.
  for (let b = 0; b < MESSAGES; b += 500_000) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "Message" (id, "clientId", segment, direction, type, "authorType", "userId",
         text, payload, "occurredAt", "createdAt")
       SELECT gen_random_uuid(), c.id, c.segment,
         (CASE WHEN k < 45 THEN 'IN' WHEN k < 95 THEN 'OUT' ELSE 'INTERNAL' END)::"MessageDirection",
         (CASE WHEN k BETWEEN 90 AND 94 THEN 'CALL' ELSE 'TEXT' END)::"MessageType",
         (CASE WHEN k < 45 THEN 'CLIENT' ELSE 'USER' END)::"MessageAuthorType",
         CASE WHEN k >= 45 THEN c."ownerId" END,
         CASE WHEN k BETWEEN 90 AND 94 THEN NULL ELSE 'matn' END,
         CASE WHEN k BETWEEN 90 AND 94 THEN jsonb_build_object('durationSec', (g.i % 4) * 40)
           ELSE '{}'::jsonb END,
         t.at, t.at
       FROM generate_series(${b + 1}, ${b + 500_000}) g(i)
       CROSS JOIN LATERAL (SELECT (g.i * 37) % 100 AS k,
         now() - ((g.i::bigint * 104729) % (${DAYS} * 1440)) * interval '1 minute' AS at) t
       JOIN "Client" c ON c.number = 1 + (g.i * 13) % ${CLIENTS}`,
    );
  }
  // Buyurtmalar (bitta to'lov qatori bilan).
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Order" (id, number, segment, status, "clientId", "sellerId", "createdById",
       "warehouseId", rate, "rateSource", "totalUzs", "paidUzs", "acceptedUzs", "itemsQuantity",
       "itemsSummary", "createdAt", "updatedAt", "deliveredAt")
     SELECT gen_random_uuid(), g.i, c.segment,
       (CASE WHEN g.i % 3 = 0 THEN 'DELIVERED' WHEN g.i % 17 = 0 THEN 'CANCELLED' ELSE 'NEW' END)::"OrderStatus",
       c.id, c."ownerId", c."ownerId", $1::uuid, 12500, 'MANUAL', 150000, 120000,
       CASE WHEN g.i % 3 = 0 THEN 120000 ELSE 0 END, 2, 'Kolodka ×2', t.at, now(),
       CASE WHEN g.i % 3 = 0 THEN t.at END
     FROM generate_series(1, ${ORDERS}) g(i)
     JOIN "Client" c ON c.number = 1 + (g.i * 7) % ${CLIENTS}
     CROSS JOIN LATERAL (SELECT now() - ((g.i::bigint * 6151) % (${DAYS} * 1440)) * interval '1 minute' AS at) t`,
    wh.id,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Order"', 'number'), ${ORDERS})`,
  );
  await prisma.$executeRawUnsafe(
    `INSERT INTO "OrderPayment" (id, "orderId", method, "methodName", currency, amount, "amountUzs",
       source, status, "createdAt")
     SELECT gen_random_uuid(), id, (ARRAY['CASH','CARD','USD'])[1 + number % 3], 'To''lov', 'UZS',
       120000, 120000, 'MANUAL',
       (CASE WHEN status = 'DELIVERED' THEN 'ACCEPTED' WHEN status = 'CANCELLED' THEN 'VOIDED'
             ELSE 'PLANNED' END)::"PaymentLineStatus", "createdAt"
     FROM "Order"`,
  );
  await prisma.$executeRawUnsafe('VACUUM ANALYZE');
  console.log(`Seed tayyor: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

function stats(ms: number[]) {
  const s = [...ms].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
  return { p50: Math.round(q(0.5)), p95: Math.round(q(0.95)), max: Math.round(s.at(-1)!) };
}

async function main() {
  const created = await ensureDatabase();
  migrate();
  const { prisma } = await import('../src/lib/prisma.js');
  const fresh = created || !!process.env.PERF_RESEED || (await prisma.deal.count()) < DEALS;
  if (fresh) await seed();
  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../src/app.js');
  const { closeAllRedis, redis } = await import('../src/lib/redis.js');
  const { closeQueues } = await import('../src/lib/queue.js');
  const { registerListeners } = await import('../src/modules/listeners.js');
  const { rollupRebuild } = await import('../src/modules/analytics/rollup.js');
  const { createImport } = await import('../src/modules/data/data.service.js');
  const { runImportJob, runExportJob } = await import('../src/modules/data/data.worker.js');
  const { createExport } = await import('../src/modules/data/data.service.js');
  const { backupConfig } = await import('../src/modules/backup/backup.config.js');
  const { runBackup } = await import('../src/modules/backup/backup.service.js');
  const { closePdfBrowser } = await import('../src/lib/pdf.js');
  const { ROLE_PERMISSIONS } = await import('@azauto/shared');
  registerListeners();
  await redis.flushdb();
  const results: Array<Record<string, unknown>> = [];

  // To'liq qayta hisoblash (2 yil): seed'dan keyin yoki agregatlar bo'sh bo'lsa.
  if (fresh || (await prisma.anDealDay.count()) === 0) {
    const t = performance.now();
    const r = await rollupRebuild();
    const ms = performance.now() - t;
    results.push({
      case: `Rollup rebuild: ${r.days} kun`,
      p50: '-',
      p95: `${Math.round(ms / 1000)} s`,
      max: '-',
      limit: '-',
      ok: 'ℹ',
    });
  }

  const app = createApp();
  const login = async (l: string) => {
    const r = await supertest(app)
      .post('/api/v1/auth/login')
      .send({ login: l, password: 'perf-password', deviceType: 'WEB' });
    if (r.status !== 200) throw new Error(`login ${l}: ${r.status}`);
    return (r.body as { accessToken: string }).accessToken;
  };
  const admin = await login('perfadmin');
  const get = (path: string, token: string) =>
    supertest(app).get(path).set('Authorization', `Bearer ${token}`);

  const timeGet = async (
    name: string,
    paths: string[],
    limit: number,
    before?: () => Promise<unknown>,
  ) => {
    for (let i = 0; i < 3; i++) {
      await before?.();
      await get(paths[i % paths.length]!, admin);
    }
    const ms: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      await before?.();
      const t = performance.now();
      const r = await get(paths[i % paths.length]!, admin);
      ms.push(performance.now() - t);
      if (r.status !== 200) throw new Error(`${name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    const s = stats(ms);
    results.push({ case: name, ...s, limit, ok: s.p95 < limit ? '✓' : '✗' });
    return s;
  };

  const only = process.env.PERF_ONLY ?? '';
  const clearDash = async () => {
    const keys = await redis.keys('dash:*');
    if (keys.length) await redis.del(...keys);
  };
  if (only !== 'import') {
    const today = new Date().toISOString().slice(0, 10);
    const yearAgo = new Date(Date.now() - 364 * 86_400_000).toISOString().slice(0, 10);
    const year = `/api/v1/analytics?from=${yearAgo}&to=${today}`;
    await timeGet('GET /analytics, 1 yil, keshsiz', [year], 300, () => redis.incr('an:ver:RETAIL'));
    await timeGet('GET /analytics, 1 yil, kesh bor', [year], 30);
    await timeGet('GET /dashboard (admin, keshsiz)', ['/api/v1/dashboard'], 250, clearDash);
    await timeGet(
      'GET /dashboard/team (20 xodim, keshsiz)',
      ['/api/v1/dashboard/team'],
      200,
      clearDash,
    );
    // Qidiruv: tezlik cheklovidan (30/10 s) qochish uchun kalit har so'rovdan oldin o'chiriladi.
    const clearRl = async () => {
      const keys = await redis.keys('rl:*');
      if (keys.length) await redis.del(...keys);
    };
    await timeGet(
      'GET /search (ism, raqam, telefon, buyurtma)',
      [
        '/api/v1/search?q=mijoz%2012345',
        '/api/v1/search?q=54321',
        '/api/v1/search?q=%2B998900012345',
        '/api/v1/search?q=Z1234',
        '/api/v1/search?q=4567',
      ],
      100,
      clearRl,
    );
  }

  // Import 100 000 qator (VALIDATE; PERF_IMPORT_APPLY=1 bo'lsa APPLY ham): RSS o'sishi.
  {
    const adminUser = await prisma.user.findFirstOrThrow({ where: { login: 'perfadmin' } });
    const actor = {
      userId: adminUser.id,
      sessionId: crypto.randomUUID(),
      role: 'ADMIN' as const,
      permissions: ROLE_PERMISSIONS.ADMIN,
      segment: 'RETAIL' as const,
      deviceType: 'WEB' as const,
      ip: '127.0.0.1',
      requestId: crypto.randomUUID(),
    };
    const csv = join(tmpRoot, 'import.csv');
    const lines = ['name,phone,region'];
    for (let i = 0; i < 100_000; i++) {
      lines.push(`Import ${i},+99891${String(i).padStart(7, '0')},`);
    }
    await writeFile(csv, lines.join('\r\n'));
    const { jobId } = await createImport(actor, {
      entity: 'CLIENTS',
      options: {},
      file: createReadStream(csv),
      tooLarge: () => false,
    });
    const measure = async (label: string, fn: () => Promise<unknown>, limitMs: number | null) => {
      global.gc?.();
      const heap0 = process.memoryUsage().heapUsed;
      const rss0 = process.memoryUsage().rss;
      let peak = rss0;
      const timer = setInterval(() => {
        peak = Math.max(peak, process.memoryUsage().rss);
      }, 50);
      const t = performance.now();
      await fn();
      const ms = performance.now() - t;
      clearInterval(timer);
      const extra = Math.round((peak - rss0) / 1024 / 1024);
      // `--expose-gc` bilan: GC'dan keyin qolgan heap (fayl xotirada ushlanmaganini ko'rsatadi).
      let kept = '';
      if (global.gc) {
        global.gc();
        kept = `, GC'dan keyin heap +${Math.round((process.memoryUsage().heapUsed - heap0) / 1024 / 1024)} MB`;
      }
      results.push({
        case: `${label} (RSS +${extra} MB${kept})`,
        p50: '-',
        p95: `${Math.round(ms / 1000)} s`,
        max: '-',
        limit: limitMs ? `${limitMs / 1000} s, 150 MB` : '150 MB',
        ok: extra < 150 && (!limitMs || ms < limitMs) ? '✓' : '✗',
      });
    };
    await measure('Import 100 000 qator: VALIDATE', () => runImportJob(jobId, 'VALIDATE'), null);
    const j = await prisma.dataJob.findUniqueOrThrow({ where: { id: jobId } });
    if (j.status !== 'AWAITING_CONFIRM' || j.processed !== 100_000) {
      throw new Error(`import: ${j.status} ${j.processed} ${j.error}`);
    }
    if (process.env.PERF_IMPORT_APPLY) {
      await prisma.dataJob.update({
        where: { id: jobId },
        data: { phase: 'APPLY', status: 'QUEUED', processed: 0, created: 0, updated: 0, failed: 0 },
      });
      await measure('Import 100 000 qator: APPLY', () => runImportJob(jobId, 'APPLY'), null);
    }
    // Eksport: dona segmentidagi 90 000+ mijoz (≈100 000).
    const ex = await createExport(actor, { entity: 'CLIENTS' });
    const n = await prisma.client.count({ where: { segment: 'RETAIL', deletedAt: null } });
    await measure(`Eksport ${n} mijoz`, () => runExportJob(ex.jobId), 60_000);
  }

  // Zaxira vaqtida API p95 (7.19): GET /dashboard (keshsiz) zaxirasiz va zaxira paytida.
  if (only !== 'import') {
    Object.assign(backupConfig, {
      localDir: join(tmpRoot, 'backup'),
      databaseUrl: DATABASE_URL,
      passphrase: null,
      enabled: false,
    });
    const sample = async () => {
      const ms: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        await clearDash();
        const t = performance.now();
        await get('/api/v1/dashboard', admin);
        ms.push(performance.now() - t);
      }
      return stats(ms);
    };
    const base = await sample();
    const running = runBackup({ kind: 'MANUAL' });
    await new Promise((r) => setTimeout(r, 300));
    const during = await sample();
    const res = await running;
    const pct = Math.round(((during.p95 - base.p95) / Math.max(1, base.p95)) * 100);
    results.push({
      case: `Zaxira paytida /dashboard p95: ${base.p95} → ${during.p95} ms (${res.status})`,
      p50: during.p50,
      p95: `${pct}%`,
      max: during.max,
      limit: '≤ 20%',
      ok: pct <= 20 ? '✓' : '✗',
    });
  }

  console.table(results);
  await closePdfBrowser();
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  await rm(tmpRoot, { recursive: true, force: true });
  if (results.some((r) => r.ok === '✗')) process.exitCode = 1;
}

await main();
