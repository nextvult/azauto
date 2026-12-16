/**
 * 1-modul tezlik mezonlari (1.21 «Tezlik»): 50 000 murojaat va 100 000 mijozli bazada doska
 * (< 300 ms) va mijozlar qidiruvi (< 200 ms). Oddiy test to'plamiga kirmaydi (uzoq).
 *
 *   pnpm --filter @azauto/api perf:crm            # azauto_perf bazasini yaratadi va o'lchaydi
 *   PERF_RESEED=1 pnpm --filter @azauto/api perf:crm  # ma'lumotni qaytadan yaratish
 *
 * Alohida baza (`azauto_perf`) va Redis 14-baza ishlatiladi: dev/test bazalariga tegmaydi.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DB = 'azauto_perf';
const DATABASE_URL =
  process.env.PERF_DATABASE_URL ?? `postgresql://postgres:1@localhost:5432/${DB}`;
const CLIENTS = Number(process.env.PERF_CLIENTS ?? 100_000);
const DEALS = Number(process.env.PERF_DEALS ?? 50_000);
const RUNS = 20;

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL: process.env.PERF_REDIS_URL ?? 'redis://localhost:6379/14',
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

const FIRST = [
  'Ali',
  'Vali',
  'Sardor',
  'Jasur',
  'Bobur',
  'Dilshod',
  'Aziz',
  'Olim',
  'Kamol',
  'Rustam',
  'Sherzod',
  'Bekzod',
  'Nodir',
  'Ulugbek',
  'Farxod',
  'Jamshid',
  'Murod',
  'Akmal',
  'Anvar',
  'Timur',
];
const LAST = [
  'Valiyev',
  'Karimov',
  'Rahimov',
  'Usmonov',
  'Toshmatov',
  'Yusupov',
  'Aliyev',
  'Saidov',
  'Ergashev',
  'Qodirov',
  'Nazarov',
  'Sobirov',
  'Hasanov',
  'Ismoilov',
  'Mirzayev',
];

async function seed() {
  const { prisma } = await import('../src/lib/prisma.js');
  const { ensureDefaultStages, listStages } =
    await import('../src/modules/pipeline/pipeline.service.js');
  const { hashPassword } = await import('../src/lib/password.js');
  console.log(`Seed: ${CLIENTS} mijoz, ${DEALS} murojaat…`);
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(
    `TRUNCATE "ClientEvent", "Deal", "ClientPhone", "ClientVehicle", "Client", "Session", "User", "PipelineStage" RESTART IDENTITY CASCADE`,
  );
  await ensureDefaultStages();
  const stages = (await listStages('RETAIL')).map((s) => s.id);
  const hash = await hashPassword('perf-password');
  await prisma.user.create({
    data: { login: 'perfadmin', name: 'Admin', role: 'ADMIN', passwordHash: hash },
  });
  const ops = [];
  for (let i = 0; i < 10; i++) {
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
  // Mijozlar: ism lotin yozuvida, searchText 1.13.2 qoidasi bo'yicha (ism, raqam, telefon raqamlari).
  await prisma.$executeRawUnsafe(
    `
    INSERT INTO "Client" (id, number, segment, name, "ownerId", "searchText", "lastMessageAt",
                          "lastInboundAt", "lastInboundChannel", "updatedAt", "purchasesCount")
    SELECT gen_random_uuid(), i, 'RETAIL',
      f || ' ' || l,
      CASE WHEN i % 5 = 0 THEN NULL ELSE ($1::uuid[])[1 + (i % 10)] END,
      lower(f || ' ' || l) || ' ' || i || ' 99890' || lpad(i::text, 7, '0'),
      CASE WHEN i % 7 = 0 THEN NULL ELSE now() - (random() * interval '365 days') END,
      now() - (random() * interval '60 days'),
      'TELEGRAM', now(), (i % 4)
    FROM generate_series(1, ${CLIENTS}) i,
      LATERAL (SELECT ($2::text[])[1 + (i % ${FIRST.length})] AS f,
                      ($3::text[])[1 + ((i / ${FIRST.length}) % ${LAST.length})] AS l) n`,
    ops,
    FIRST,
    LAST,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Client"', 'number'), ${CLIENTS})`,
  );
  await prisma.$executeRawUnsafe(`
    INSERT INTO "ClientPhone" (id, "clientId", segment, raw, e164, key, "isPrimary", position)
    SELECT gen_random_uuid(), c.id, 'RETAIL', '90' || lpad(c.number::text, 7, '0'),
      '+99890' || lpad(c.number::text, 7, '0'), '90' || lpad(c.number::text, 7, '0'), true, 0
    FROM "Client" c`);
  // Murojaatlar: har mijozga ko'pi bilan bitta; 60% OPEN, 20% WON, 15% LOST, 5% UNSORTED.
  await prisma.$executeRawUnsafe(
    `
    INSERT INTO "Deal" (id, number, "clientId", segment, status, "stageId", amount, "needsReply",
                        "lastActivityAt", "createdAt", "updatedAt")
    SELECT gen_random_uuid(), c.number, c.id, 'RETAIL', s.status::"DealStatus",
      CASE WHEN s.status = 'UNSORTED' THEN NULL ELSE ($1::uuid[])[1 + (c.number % 5)] END,
      round((random() * 5000000)::numeric, 2), c.number % 3 = 0,
      now() - (random() * interval '60 days'), now() - interval '61 days', now()
    FROM "Client" c,
      LATERAL (SELECT CASE
        WHEN c.number % 20 < 12 THEN 'OPEN' WHEN c.number % 20 < 16 THEN 'WON'
        WHEN c.number % 20 < 19 THEN 'LOST'
        WHEN c."ownerId" IS NULL THEN 'UNSORTED' ELSE 'OPEN' END AS status) s
    WHERE c.number <= ${DEALS}`,
    stages,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Deal"', 'number'), ${DEALS})`,
  );
  await prisma.$executeRawUnsafe('VACUUM ANALYZE');
  console.log(`Seed tayyor: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

function stats(ms: number[]) {
  const s = [...ms].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
  return { p50: q(0.5), p95: q(0.95), max: s.at(-1)! };
}

async function main() {
  const created = await ensureDatabase();
  migrate();
  const { prisma } = await import('../src/lib/prisma.js');
  if (created || process.env.PERF_RESEED || (await prisma.client.count()) < CLIENTS) await seed();

  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../src/app.js');
  const { closeAllRedis, redis } = await import('../src/lib/redis.js');
  const { closeQueues } = await import('../src/lib/queue.js');
  await redis.flushdb();
  const app = createApp();
  const login = async (l: string) => {
    const r = await supertest(app)
      .post('/api/v1/auth/login')
      .send({ login: l, password: 'perf-password', deviceType: 'WEB' });
    if (r.status !== 200) throw new Error(`login ${l}: ${r.status}`);
    return (r.body as { accessToken: string }).accessToken;
  };
  const admin = await login('perfadmin');
  const op = await login('perfop3');
  const counts = await prisma.$queryRaw<Array<{ clients: number; deals: number; open: number }>>`
    SELECT (SELECT count(*)::int FROM "Client") AS clients, (SELECT count(*)::int FROM "Deal") AS deals,
      (SELECT count(*)::int FROM "Deal" WHERE status = 'OPEN') AS open`;
  console.log('Baza:', counts[0]);

  const cases: Array<{ name: string; path: string; token: string; limit: number }> = [
    { name: 'Doska (admin, hammasi)', path: '/api/v1/deals/board', token: admin, limit: 300 },
    {
      name: 'Doska (admin, includeClosed)',
      path: '/api/v1/deals/board?includeClosed=true',
      token: admin,
      limit: 300,
    },
    { name: "Doska (operator, o'zi)", path: '/api/v1/deals/board', token: op, limit: 300 },
    {
      name: 'Doska (admin, q=karimov)',
      path: '/api/v1/deals/board?q=karimov',
      token: admin,
      limit: 300,
    },
    { name: 'Doska ustuni (old=true)', path: '', token: admin, limit: 300 },
    { name: 'Mijozlar (filtrsiz)', path: '/api/v1/clients', token: op, limit: 200 },
    {
      name: 'Qidiruv: q=али (kirill)',
      path: `/api/v1/clients?q=${encodeURIComponent('али')}`,
      token: op,
      limit: 200,
    },
    {
      name: 'Qidiruv: q=sardor rahimov',
      path: '/api/v1/clients?q=sardor%20rahimov',
      token: op,
      limit: 200,
    },
    {
      name: 'Qidiruv: q=4567 (telefon oxiri)',
      path: '/api/v1/clients?q=4567',
      token: op,
      limit: 200,
    },
    {
      name: 'Qidiruv: q=99890001234 (aniq raqam)',
      path: '/api/v1/clients?q=99890001234',
      token: op,
      limit: 200,
    },
    { name: 'Qidiruv: q=zzqx (topilmaydi)', path: '/api/v1/clients?q=zzqx', token: op, limit: 200 },
    {
      name: 'Tab sonlari (q=valiyev)',
      path: '/api/v1/clients/counts?q=valiyev',
      token: op,
      limit: 200,
    },
  ];
  const stage = (
    await prisma.pipelineStage.findFirstOrThrow({
      where: { segment: 'RETAIL' },
      orderBy: { position: 'asc' },
    })
  ).id;
  cases[4]!.path = `/api/v1/deals/board/stages/${stage}?old=true`;

  const results = [];
  for (const c of cases) {
    for (let i = 0; i < 3; i++)
      await supertest(app).get(c.path).set('Authorization', `Bearer ${c.token}`);
    const ms: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const t = performance.now();
      const r = await supertest(app).get(c.path).set('Authorization', `Bearer ${c.token}`);
      ms.push(performance.now() - t);
      if (r.status !== 200) throw new Error(`${c.name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    const s = stats(ms);
    results.push({
      case: c.name,
      ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Math.round(v)])),
      limit: c.limit,
      ok: s.p95 < c.limit ? '✓' : '✗',
    });
  }
  console.table(results);
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  if (results.some((r) => r.ok !== '✓')) process.exitCode = 1;
}

await main();
