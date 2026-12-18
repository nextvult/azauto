/**
 * 9-modul tezlik mezoni (9.10.3): PBX `POST route` javobi p95 < 300 ms (mijoz bazasi katta
 * bo'lganda ham). Qo'shimcha: `ring-list`, `completed` (navbatga qo'yish) va
 * `processCompletedCall` vaqti. Oddiy test to'plamiga kirmaydi.
 *
 *   pnpm --filter @azauto/api perf:integrations
 *   PERF_RESEED=1 PERF_DATABASE_URL=postgresql://… PERF_REDIS_DB=6 pnpm --filter @azauto/api perf:integrations
 *
 * Standart: alohida baza (`azauto_perf_integrations`) va Redis 6-baza.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DATABASE_URL =
  process.env.PERF_DATABASE_URL ??
  'postgresql://postgres:1@localhost:5432/azauto_perf_integrations';
const DB = new URL(DATABASE_URL).pathname.slice(1);
const CLIENTS = Number(process.env.PERF_CLIENTS ?? 5000);
const RUNS = 60;

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL: `redis://localhost:6379/${process.env.PERF_REDIS_DB ?? '6'}`,
  NODE_ENV: 'development',
  INTEGRATIONS_MODE: 'sandbox',
  LOG_LEVEL: process.env.PERF_LOG_LEVEL ?? 'silent',
  JWT_ACCESS_SECRET: 'perf-access-secret-that-is-long-enough-0123456789',
  JWT_SHOP_SECRET: 'perf-shop-secret-that-is-long-enough-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  FILES_DIR: process.env.FILES_DIR ?? '/tmp/azauto-perf-files',
  FILE_URL_SECRET: 'perf-file-url-secret-that-is-long-enough-0123456789',
});

async function ensureDatabase(): Promise<boolean> {
  const c = new pg.Client({ connectionString: ADMIN_URL });
  await c.connect();
  const r = await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB]);
  if (!r.rowCount) await c.query(`CREATE DATABASE ${DB}`);
  await c.end();
  const d = new pg.Client({ connectionString: DATABASE_URL });
  await d.connect();
  await d.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  await d.end();
  return !r.rowCount;
}

const phoneOf = (i: number) => `+99890${String(1_000_000 + i).slice(-7)}`;

async function seed() {
  const { prisma } = await import('../src/lib/prisma.js');
  const { ingestLead } = await import('../src/modules/deals/ingest.service.js');
  const { hashPassword } = await import('../src/lib/password.js');
  const { ensureDefaultStages } = await import('../src/modules/pipeline/pipeline.service.js');
  await ensureDefaultStages();
  console.log(`Seed: ${CLIENTS} mijoz…`);
  const t0 = Date.now();
  const hash = await hashPassword('password-123');
  const users = [];
  for (let i = 0; i < 20; i++) {
    users.push(
      await prisma.user.upsert({
        where: { login: `perf-op${i}` },
        create: {
          login: `perf-op${i}`,
          name: `Op ${i}`,
          role: 'OPERATOR',
          passwordHash: hash,
          extension: String(101 + i),
        },
        update: {},
      }),
    );
  }
  for (let i = 0; i < CLIENTS; i++) {
    await ingestLead({
      segment: 'RETAIL',
      channel: 'FORM',
      phones: [phoneOf(i)],
      name: `Mijoz ${i}`,
      defaultOwnerId: users[i % users.length]!.id,
    });
  }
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
  execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL },
    stdio: 'pipe',
  });
  const { prisma } = await import('../src/lib/prisma.js');
  if (created || process.env.PERF_RESEED || (await prisma.client.count()) < CLIENTS) await seed();
  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../src/app.js');
  const { closeAllRedis, redis } = await import('../src/lib/redis.js');
  const { closeQueues } = await import('../src/lib/queue.js');
  const { SYSTEM_ACTOR } = await import('../src/lib/actor.js');
  const { registerIntegrations } = await import('../src/modules/integrations/index.js');
  const { createIntegration } =
    await import('../src/modules/integrations/core/integrations.service.js');
  const { sha256Hex } = await import('../src/modules/integrations/core/signature.js');
  const { processCompletedCall } =
    await import('../src/modules/integrations/telephony/calls.service.js');
  await redis.flushdb();
  registerIntegrations();
  const app = createApp();
  await prisma.integration.deleteMany({ where: { kind: 'PBX' } });
  const key = 'perf-agent-key';
  const pbx = await createIntegration(
    {
      kind: 'PBX',
      name: 'Perf',
      status: 'CONNECTED',
      config: {
        allowedIps: ['127.0.0.1', '::1', '::ffff:127.0.0.1'],
        lines: [],
        neverRingExtensions: ['100'],
      },
      secrets: { agentKeyHash: sha256Hex(key) },
    },
    SYSTEM_ACTOR,
  );

  const results: Array<Record<string, unknown>> = [];
  const timePost = async (
    name: string,
    path: string,
    body: (i: number) => object,
    limit: number,
  ) => {
    for (let i = 0; i < 3; i++)
      await supertest(app).post(path).set('X-Agent-Key', key).send(body(i));
    const ms: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const t = performance.now();
      const r = await supertest(app).post(path).set('X-Agent-Key', key).send(body(i));
      ms.push(performance.now() - t);
      if (r.status >= 300) throw new Error(`${name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    const s = stats(ms);
    results.push({ case: name, ...s, limit, ok: s.p95 < limit ? '✓' : '✗' });
  };
  const base = `/api/hooks/pbx/${pbx.id}`;
  await timePost(
    'PBX route (mas`ul avval)',
    `${base}/route`,
    (i) => ({ callId: `r${i}`, phone: phoneOf((i * 37) % CLIENTS) }),
    300,
  );
  await timePost(
    'PBX ring-list (20 ichki raqam)',
    `${base}/ring-list`,
    () => ({ extensions: Array.from({ length: 20 }, (_, k) => String(100 + k)) }),
    300,
  );
  await timePost(
    'PBX completed (navbatga)',
    `${base}/completed`,
    (i) => ({
      callId: `perf-${Date.now()}-${i}`,
      direction: 'IN',
      phone: phoneOf(i),
      answered: true,
      talkSec: 30,
      startedAt: new Date(Date.now() - 60_000).toISOString(),
      endedAt: new Date().toISOString(),
    }),
    300,
  );
  const ms: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const t = performance.now();
    await processCompletedCall({
      source: 'PBX',
      externalId: `perf-direct-${Date.now()}-${i}`,
      direction: i % 2 ? 'IN' : 'OUT',
      result: 'ANSWERED',
      phone: phoneOf((i * 13) % CLIENTS),
      segment: 'RETAIL',
      isWholesaleLine: false,
      startedAt: new Date(Date.now() - 60_000),
      endedAt: new Date(),
      talkSec: 30,
    });
    ms.push(performance.now() - t);
  }
  const s = stats(ms);
  results.push({ case: 'processCompletedCall', ...s, limit: 1000, ok: s.p95 < 1000 ? '✓' : '✗' });
  console.table(results);
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  if (results.some((r) => r.ok === '✗')) process.exitCode = 1;
}

await main();
