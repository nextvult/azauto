/**
 * 3-modul tezlik mezonlari (3.28 «Tezlik»): 200 000 vazifa (50 000 ochiq), 50 xodim.
 * Oddiy test to'plamiga kirmaydi (uzoq).
 *
 *   pnpm --filter @azauto/api perf:tasks
 *   PERF_RESEED=1 PERF_TASKS=400000 PERF_OPEN=100000 pnpm --filter @azauto/api perf:tasks
 *
 * Alohida baza (`azauto_perf_tasks`) va Redis 12-baza: dev/test bazalariga tegmaydi.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DB = 'azauto_perf_tasks';
const DATABASE_URL =
  process.env.PERF_DATABASE_URL ?? `postgresql://postgres:1@localhost:5432/${DB}`;
const TASKS = Number(process.env.PERF_TASKS ?? 200_000);
const OPEN = Number(process.env.PERF_OPEN ?? 50_000);
const CLIENTS = Number(process.env.PERF_CLIENTS ?? 50_000);
const OPS = 48; // + 2 admin + 2 optom: notify() — 50 qabul qiluvchi (48 operator + 2 admin nusxasi)
const RUNS = 30;

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL: process.env.PERF_REDIS_URL ?? 'redis://localhost:6379/12',
  NODE_ENV: 'development',
  LOG_LEVEL: 'silent',
  JWT_ACCESS_SECRET: 'perf-access-secret-that-is-long-enough-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  FILES_DIR: process.env.FILES_DIR ?? '/tmp/azauto-perf-files',
  FILE_URL_SECRET: 'perf-file-url-secret-that-is-long-enough-0123456789',
  VAPID_PUBLIC_KEY:
    'BEXgQ3z1eiNYQalKhSehUxnN5rbFCcNglTN851-hj0XUT9obaribNg4bAHOMmvE6wqUycQKhPuTkTr1OCA9VAP4',
  VAPID_PRIVATE_KEY: 'KfArqM85ozbuD9NT7mEuDBCwgNBc5ew08JXONJLEQ1o',
  VAPID_SUBJECT: 'mailto:perf@example.com',
});

async function ensureDatabase(): Promise<boolean> {
  const c = new pg.Client({ connectionString: ADMIN_URL });
  await c.connect();
  const r = await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB]);
  if (!r.rowCount) await c.query(`CREATE DATABASE ${DB}`);
  await c.end();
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
  const { ensureDefaultStages, listStages } =
    await import('../src/modules/pipeline/pipeline.service.js');
  const { hashPassword } = await import('../src/lib/password.js');
  console.log(`Seed: ${TASKS} vazifa (${OPEN} ochiq), ${CLIENTS} mijoz, ${OPS + 4} xodim…`);
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(`TRUNCATE "Task", "TaskDedupKey", "Notification",
    "PushSubscription", "ClientEvent", "Deal", "ClientPhone", "Client", "Session", "User",
    "PipelineStage" RESTART IDENTITY CASCADE`);
  await ensureDefaultStages();
  const stage = (await listStages('RETAIL'))[0]!.id;
  const hash = await hashPassword('perf-password');
  for (let i = 0; i < 2; i++) {
    await prisma.user.create({
      data: { login: `perfadmin${i}`, name: `Admin ${i}`, role: 'ADMIN', passwordHash: hash },
    });
    await prisma.user.create({
      data: {
        login: `perfwm${i}`,
        name: `Optom ${i}`,
        role: 'WHOLESALE_MANAGER',
        passwordHash: hash,
      },
    });
  }
  const ops: string[] = [];
  for (let i = 0; i < OPS; i++) {
    ops.push(
      (
        await prisma.user.create({
          data: {
            login: `perfop${i}`,
            name: `Operator ${i}`,
            role: 'OPERATOR',
            passwordHash: hash,
          },
        })
      ).id,
    );
  }
  // Mijozlar: hammasi mas'ulli (operatorlar orasida), bittadan ochiq murojaat.
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Client" (id, number, segment, name, "ownerId", "searchText", "updatedAt")
     SELECT gen_random_uuid(), i, 'RETAIL', 'Mijoz ' || i, ($1::uuid[])[1 + (i % ${OPS})],
       'mijoz ' || i, now()
     FROM generate_series(1, ${CLIENTS}) i`,
    ops,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Client"', 'number'), ${CLIENTS})`,
  );
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Deal" (id, number, "clientId", segment, status, "stageId", "updatedAt",
       "lastActivityAt")
     SELECT gen_random_uuid(), c.number, c.id, 'RETAIL', 'OPEN', $1::uuid, now(), now()
     FROM "Client" c`,
    stage,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Deal"', 'number'), ${CLIENTS})`,
  );
  // Vazifalar: avval ochiqlari (muddat −10…+10 kun), keyin bajarilganlar (o'tgan 180 kun).
  // Ochiq `COMPLAINT` — aloqa vazifasi noyob indeksi va slot indeksiga tegmaydi.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Task" (id, segment, "clientId", "dealId", "ownerId", type, text, "dueAt", status,
      origin, "createdByType", "duePushSentAt", "createdAt", "updatedAt", "completedAt", result,
      "closedByType", "closedById")
    SELECT gen_random_uuid(), 'RETAIL', c.id, d.id, c."ownerId",
      (CASE WHEN g.i % 7 = 0 THEN 'CHECK_AND_REPLY' ELSE 'COMPLAINT' END)::"TaskType",
      'Vazifa ' || g.i,
      CASE WHEN g.i <= ${OPEN} THEN now() + ((g.i % 28800) - 14400) * interval '1 minute'
           ELSE now() - (g.i % 259200) * interval '1 minute' END,
      (CASE WHEN g.i <= ${OPEN} THEN 'OPEN' ELSE 'DONE' END)::"TaskStatus",
      'MANUAL', 'USER',
      CASE WHEN g.i <= ${OPEN} AND (g.i % 28800) < 14400 THEN now() END,
      now() - interval '200 days', now(),
      CASE WHEN g.i > ${OPEN} THEN now() - (g.i % 259200) * interval '1 minute' END,
      (CASE WHEN g.i > ${OPEN} THEN 'TALKED' END)::"TaskResult",
      (CASE WHEN g.i > ${OPEN} THEN 'USER' END)::"ActorType",
      CASE WHEN g.i > ${OPEN} THEN c."ownerId" END
    FROM generate_series(1, ${TASKS}) g(i)
    JOIN "Client" c ON c.number = 1 + (g.i % ${CLIENTS})
    JOIN "Deal" d ON d."clientId" = c.id`);
  // Bildirishnomalar: har xodimga 200 tadan (yarmi o'qilmagan).
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Notification" (id, "userId", type, segment, "clientId", data, count, "isRead",
       "readAt", "createdAt", "lastAt")
     SELECT gen_random_uuid(), u.id, 'COMPLAINT', 'RETAIL', NULL, '{}', 1, g.i % 2 = 0,
       CASE WHEN g.i % 2 = 0 THEN now() END, now() - g.i * interval '1 minute',
       now() - g.i * interval '1 minute'
     FROM "User" u, generate_series(1, 200) g(i)`,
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
  if (created || process.env.PERF_RESEED || (await prisma.task.count()) < TASKS) await seed();

  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../src/app.js');
  const { closeAllRedis, redis } = await import('../src/lib/redis.js');
  const { closeQueues } = await import('../src/lib/queue.js');
  const { registerListeners } = await import('../src/modules/listeners.js');
  const { upsertAutoTask } = await import('../src/modules/tasks/auto.service.js');
  const { notify } = await import('../src/modules/notifications/notifications.service.js');
  const { runDuePush } = await import('../src/jobs/tasks.js');
  registerListeners();
  await redis.flushdb();
  const app = createApp();
  const login = async (l: string) => {
    const r = await supertest(app)
      .post('/api/v1/auth/login')
      .send({ login: l, password: 'perf-password', deviceType: 'WEB' });
    if (r.status !== 200) throw new Error(`login ${l}: ${r.status}`);
    return (r.body as { accessToken: string }).accessToken;
  };
  const admin = await login('perfadmin0');
  const op = await login('perfop3');
  const [cnt] = await prisma.$queryRaw<Array<{ tasks: number; open: number }>>`
    SELECT count(*)::int AS tasks, count(*) FILTER (WHERE status = 'OPEN')::int AS open FROM "Task"`;
  console.log('Baza:', cnt);

  const get = (path: string, token: string) =>
    supertest(app).get(path).set('Authorization', `Bearer ${token}`);
  const cases: Array<{ name: string; path: string; token: string; limit: number }> = [
    { name: 'Doska (admin)', path: '/api/v1/tasks/board', token: admin, limit: 200 },
    { name: 'Doska (operator)', path: '/api/v1/tasks/board', token: op, limit: 100 },
    {
      name: 'Doska ustuni «Keyingi kunlar» (admin)',
      path: '/api/v1/tasks/board/upcoming',
      token: admin,
      limit: 200,
    },
    { name: 'Bajarilganlar (admin)', path: '/api/v1/tasks/done', token: admin, limit: 200 },
    { name: 'GET /tasks/counts (admin)', path: '/api/v1/tasks/counts', token: admin, limit: 100 },
    { name: 'GET /tasks/counts (operator)', path: '/api/v1/tasks/counts', token: op, limit: 100 },
    { name: 'GET /badges (admin)', path: '/api/v1/badges', token: admin, limit: 100 },
    { name: 'GET /badges (operator)', path: '/api/v1/badges', token: op, limit: 100 },
    {
      name: 'unread-count (operator)',
      path: '/api/v1/notifications/unread-count',
      token: op,
      limit: 10,
    },
  ];
  const results: Array<Record<string, unknown>> = [];
  for (const c of cases) {
    for (let i = 0; i < 3; i++) await get(c.path, c.token);
    const ms: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const t = performance.now();
      const r = await get(c.path, c.token);
      ms.push(performance.now() - t);
      if (r.status !== 200) throw new Error(`${c.name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    const s = stats(ms);
    results.push({ case: c.name, ...s, limit: c.limit, ok: s.p95 < c.limit ? '✓' : '✗' });
  }

  // upsertAutoTask: har chaqiruv boshqa mijozga (yangi slot), keyin o'shalarga qayta (birlashtirish).
  {
    const clients = await prisma.client.findMany({
      orderBy: { number: 'desc' },
      take: RUNS * 2,
      select: { id: true },
    });
    const ms: number[] = [];
    for (const [i, c] of clients.entries()) {
      const t = performance.now();
      await upsertAutoTask({
        clientId: c.id,
        kind: i % 2 ? 'CALL_MISSED' : 'AWAITING_REPLY',
        dueAt: new Date(Date.now() + 60_000),
        line: { code: 'perf' },
        actorType: 'SYSTEM',
      });
      ms.push(performance.now() - t);
    }
    for (const c of clients.slice(0, RUNS)) {
      const t = performance.now();
      await upsertAutoTask({
        clientId: c.id,
        kind: 'CALL_MISSED',
        dueAt: new Date(Date.now() + 30_000),
        line: { code: 'perf2' },
        actorType: 'SYSTEM',
      });
      ms.push(performance.now() - t);
    }
    const s = stats(ms.slice(3));
    results.push({ case: 'upsertAutoTask', ...s, limit: 20, ok: s.p95 < 20 ? '✓' : '✗' });
  }

  // notify(): mas'ulsiz mijoz → segmentdagi hamma operator + admin nusxasi, bitta INSERT.
  {
    const free = await prisma.client.findMany({ take: RUNS + 3, orderBy: { number: 'asc' } });
    await prisma.client.updateMany({
      where: { id: { in: free.map((c) => c.id) } },
      data: { ownerId: null },
    });
    const ms: number[] = [];
    let recipients = 0;
    for (const c of free) {
      const t = performance.now();
      const r = await notify({ type: 'NEW_MESSAGE', clientId: c.id, data: { text: 'Salom' } });
      ms.push(performance.now() - t);
      recipients = r.recipients;
    }
    const s = stats(ms.slice(3));
    results.push({
      case: `notify() → ${recipients} qabul qiluvchi`,
      ...s,
      limit: 30,
      ok: s.p95 < 30 ? '✓' : '✗',
    });
  }

  // tasks.duePush: 1000 ta muddati endi kelgan vazifa bir tickda.
  {
    await prisma.$executeRawUnsafe(`
      UPDATE "Task" SET "dueAt" = now() - interval '1 minute', "duePushSentAt" = NULL
      WHERE id IN (SELECT id FROM "Task" WHERE status = 'OPEN' AND "dueAt" > now() + interval '1 day'
        ORDER BY id LIMIT 1000)`);
    const t = performance.now();
    const n = await runDuePush();
    const ms = performance.now() - t;
    results.push({
      case: `tasks.duePush: ${n} vazifa`,
      p50: '-',
      p95: `${Math.round(ms)} ms`,
      max: '-',
      limit: '2000 ms',
      ok: ms < 2000 && n === 1000 ? '✓' : '✗',
    });
  }

  console.table(results);
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  if (results.some((r) => r.ok !== '✓')) process.exitCode = 1;
}

await main();
