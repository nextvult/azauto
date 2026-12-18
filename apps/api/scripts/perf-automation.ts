/**
 * 6-modul tezlik mezonlari (6.15 «Tezlik»): 100 000 mijoz, 50 000 murojaat.
 * Oddiy test to'plamiga kirmaydi (uzoq).
 *
 *   pnpm --filter @azauto/api perf:automation
 *   PERF_RESEED=1 PERF_CLIENTS=200000 pnpm --filter @azauto/api perf:automation
 *
 * Alohida baza (`azauto_perf_m6`) va Redis `PERF_REDIS_DB` (standart 2): dev/test bazalariga
 * tegmaydi. O'lchanadi:
 *   1) proyeksiya tinglovchisi (`message.received` / `message.sent`) p95 < 20 ms;
 *   2) har rejali qoida o'tishidagi eng sekin SQL so'rovi < 100 ms va `EXPLAIN`da katta
 *      jadvallarda ketma-ket o'qish (Seq Scan) yo'q;
 *   3) DELAYED job vaqti kelgandan harakatgacha p95 < 5 s;
 *   4) 50 000 kechiktirilgan job bilan Redis xotirasi < 100 MB;
 *   5) `GET /automation/rules` < 150 ms (kesh bo'sh holatda).
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DB = 'azauto_perf_m6';
const DATABASE_URL =
  process.env.PERF_DATABASE_URL ?? `postgresql://postgres:1@localhost:5432/${DB}`;
const REDIS_DB = process.env.PERF_REDIS_DB ?? '2';
const CLIENTS = Number(process.env.PERF_CLIENTS ?? 100_000);
const DEALS = Number(process.env.PERF_DEALS ?? 50_000);
const DELAYED_JOBS = Number(process.env.PERF_DELAYED_JOBS ?? 50_000);
const OPS = 20;
const BIG_TABLES = ['Client', 'Deal', 'AutomationClientState', 'Task', 'RuleFiring', 'Message'];

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL: process.env.PERF_REDIS_URL ?? `redis://localhost:6379/${REDIS_DB}`,
  // `test` — Prisma so'rov hodisalari (davomiylik) yoqiladi (lib/prisma.ts).
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  INTEGRATIONS_MODE: 'sandbox',
  JWT_ACCESS_SECRET: 'perf-access-secret-that-is-long-enough-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  FILES_DIR: process.env.FILES_DIR ?? '/tmp/azauto-perf-m6-files',
  FILE_URL_SECRET: 'perf-file-url-secret-that-is-long-enough-0123456789',
  WEB_ORIGIN: 'http://localhost:5173',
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
  console.log(`Seed: ${CLIENTS} mijoz, ${DEALS} murojaat…`);
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(`TRUNCATE "RuleFiring", "RuleRun", "FollowUpChain",
    "AutomationClientState", "AutomationRule", "Task", "TaskDedupKey", "Notification",
    "ClientEvent", "Deal", "ClientPhone", "Client", "Session", "User", "PipelineStage"
    RESTART IDENTITY CASCADE`);
  await ensureDefaultStages();
  const retail = await listStages('RETAIL');
  const stageIds = retail.map((s) => s.id);
  const hash = await hashPassword('perf-password');
  for (let i = 0; i < 2; i++) {
    await prisma.user.create({
      data: { login: `perfadmin${i}`, name: `Admin ${i}`, role: 'ADMIN', passwordHash: hash },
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
  // Mijozlar: 80% chakana, 20% optom; yarmi mas'ulli.
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Client" (id, number, segment, name, "ownerId", "searchText", "updatedAt",
       "lastMessageAt")
     SELECT gen_random_uuid(), i, (CASE WHEN i % 5 = 0 THEN 'WHOLESALE' ELSE 'RETAIL' END)::"Segment",
       'Mijoz ' || i, CASE WHEN i % 2 = 0 THEN ($1::uuid[])[1 + (i % ${OPS})] END,
       'mijoz ' || i, now(), now() - (i % 86400) * interval '1 minute'
     FROM generate_series(1, ${CLIENTS}) i`,
    ops,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Client"', 'number'), ${CLIENTS})`,
  );
  // Murojaatlar: 40% ochiq (bosqichlar bo'yicha), qolgani yopilgan.
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Deal" (id, number, "clientId", segment, status, "stageId", "updatedAt",
       "lastActivityAt", "createdAt", "closedAt")
     SELECT gen_random_uuid(), c.number, c.id, 'RETAIL',
       (CASE WHEN c.number % 5 < 2 THEN 'OPEN' WHEN c.number % 5 = 2 THEN 'WON' ELSE 'LOST' END)::"DealStatus",
       ($1::uuid[])[1 + (c.number % ${stageIds.length})], now(),
       now() - (c.number % 43200) * interval '1 minute', now() - (c.number % 86400) * interval '1 minute',
       CASE WHEN c.number % 5 >= 2 THEN now() - (c.number % 43200) * interval '1 minute' END
     FROM "Client" c WHERE c.segment = 'RETAIL' ORDER BY c.number LIMIT ${DEALS}`,
    stageIds,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Deal"', 'number'), ${CLIENTS})`,
  );
  // Proyeksiya: har mijozga; 5% javob kutmoqda, yarmida qo'lda chiquvchi xabar.
  await prisma.$executeRawUnsafe(
    `INSERT INTO "AutomationClientState" ("clientId", segment, "lastMessageAt",
       "lastMessageDirection", "lastMessageAuthor", "lastOutboundAt", "lastManualOutboundAt",
       "lastManualOutboundUserId", "lastInboundAt", "lastInboundChannel", "lastInboundKind",
       "awaitingSince", "updatedAt")
     SELECT c.id, c.segment, c."lastMessageAt",
       (CASE WHEN c.number % 2 = 0 THEN 'OUT' ELSE 'IN' END)::"MsgDirection",
       (CASE WHEN c.number % 2 = 0 THEN 'USER' ELSE 'CLIENT' END)::"MsgAuthor",
       CASE WHEN c.number % 2 = 0 THEN c."lastMessageAt" END,
       CASE WHEN c.number % 2 = 0 THEN c."lastMessageAt" END,
       CASE WHEN c.number % 2 = 0 THEN c."ownerId" END,
       CASE WHEN c.number % 2 = 1 THEN c."lastMessageAt" END,
       (CASE WHEN c.number % 2 = 1 THEN 'TELEGRAM' END)::"Channel",
       (CASE WHEN c.number % 2 = 1 THEN 'MESSAGE' END)::"InboundKind",
       CASE WHEN c.number % 20 = 1 THEN c."lastMessageAt" END, now()
     FROM "Client" c`,
  );
  // Vazifalar: 30 000 (6 000 ochiq), bir qismi avtomatik turli.
  await prisma.$executeRawUnsafe(
    `
    INSERT INTO "Task" (id, segment, "clientId", "dealId", "ownerId", type, text, "dueAt", status,
      origin, "createdByType", "createdAt", "updatedAt", "completedAt", "autoKind")
    SELECT gen_random_uuid(), 'RETAIL', d."clientId", d.id,
      COALESCE(c."ownerId", ($1::uuid[])[1]), 'COMPLAINT'::"TaskType",
      'Vazifa ' || d.number,
      now() + ((d.number % 2880) - 1440) * interval '1 minute',
      (CASE WHEN d.number % 5 = 0 THEN 'OPEN' ELSE 'DONE' END)::"TaskStatus",
      'MANUAL', 'USER', now() - interval '30 days', now(),
      CASE WHEN d.number % 5 <> 0 THEN now() - (d.number % 43200) * interval '1 minute' END,
      CASE WHEN d.number % 3 = 0 THEN 'PURCHASE_REMINDER' END
    FROM "Deal" d JOIN "Client" c ON c.id = d."clientId" ORDER BY d.number LIMIT 30000`,
    ops,
  );
  // Zanjirlar: 2 000 faol.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "FollowUpChain" (id, "dealId", "clientId", status, "enteredAt", "anchorAt", step,
      "nextStepAt", "updatedAt")
    SELECT gen_random_uuid(), d.id, d."clientId", 'ACTIVE', now(), now(), 1,
      now() + (d.number % 2880) * interval '1 minute', now()
    FROM "Deal" d WHERE d.status = 'OPEN' ORDER BY d.number LIMIT 2000`);
  // Harakatlar tarixi: 200 000.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "RuleFiring" (id, "ruleKey", "dedupeKey", status, action, "clientId", "firedAt",
      "updatedAt")
    SELECT gen_random_uuid(),
      (ARRAY['silence_15min','awaiting_reply_task','stage_auto_message','night_autoreply'])[1 + g % 4],
      'seed.' || g, 'DONE', 'TASK', c.id, now() - (g % 129600) * interval '1 minute', now()
    FROM generate_series(1, 200000) g JOIN "Client" c ON c.number = 1 + (g % ${CLIENTS})`);
  await prisma.$executeRawUnsafe('ANALYZE');
  console.log(`Seed tayyor: ${Math.round((Date.now() - t0) / 1000)} s`);
}

function stats(ms: number[]) {
  const s = [...ms].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
  return { p50: Math.round(q(0.5)), p95: Math.round(q(0.95)), max: Math.round(s.at(-1)!) };
}

type Row = {
  case: string;
  p50: number | string;
  p95: number | string;
  max: number | string;
  limit: string;
  ok: string;
};

async function main() {
  const created = await ensureDatabase();
  migrate();
  const { prisma } = await import('../src/lib/prisma.js');
  if (created || process.env.PERF_RESEED || (await prisma.client.count()) < CLIENTS) await seed();

  const { redis, closeAllRedis } = await import('../src/lib/redis.js');
  const { closeQueues, getNamedQueue } = await import('../src/lib/queue.js');
  const { zonedTimeToUtc, localDate } = await import('../src/lib/time.js');
  const { registerAutomation } = await import('../src/modules/automation/automation.listeners.js');
  const { registerCrm } = await import('../src/modules/clients/crm.listeners.js');
  const { dispatchAutomationEvent } = await import('../src/modules/automation/engine/dispatch.js');
  const { listRules, registerRule } = await import('../src/modules/automation/engine/registry.js');
  const { ensureRuleRows, clock } = await import('../src/modules/automation/engine/state.js');
  const { previewRule } = await import('../src/modules/automation/engine/runner.js');
  const { ruleQueueName, scheduleRuleJob, startRuleWorkers } =
    await import('../src/modules/automation/engine/queues.js');
  const { invalidatePanel } = await import('../src/modules/automation/automation.service.js');
  registerCrm();
  registerAutomation();
  await redis.flushdb();

  const results: Row[] = [];
  const TZ = 'Asia/Tashkent';

  // --- 1) Proyeksiya tinglovchisi ---
  {
    const clients = await prisma.client.findMany({
      where: { segment: 'RETAIL' },
      select: { id: true },
      take: 203,
      orderBy: { number: 'desc' },
    });
    const inMs: number[] = [];
    const outMs: number[] = [];
    for (const c of clients) {
      const now = new Date();
      let t = performance.now();
      await dispatchAutomationEvent('message.received', {
        messageId: crypto.randomUUID(),
        clientId: c.id,
        dealId: null,
        segment: 'RETAIL',
        channel: 'TELEGRAM',
        accountId: null,
        identityId: null,
        type: 'TEXT',
        kind: 'MESSAGE',
        textPreview: 'Salom, narxi qancha?',
        occurredAt: now.toISOString(),
        ownerIdAtReceive: null,
        isNewClient: false,
        isNewDeal: false,
      });
      inMs.push(performance.now() - t);
      t = performance.now();
      await dispatchAutomationEvent('message.sent', {
        messageId: crypto.randomUUID(),
        clientId: c.id,
        dealId: null,
        segment: 'RETAIL',
        authorType: 'USER',
        userId: null,
        channel: 'TELEGRAM',
        accountId: null,
        at: new Date().toISOString(),
      });
      outMs.push(performance.now() - t);
    }
    for (const [name, ms] of [
      ['proyeksiya: message.received (tinglovchilar bilan)', inMs],
      ['proyeksiya: message.sent (tinglovchilar bilan)', outMs],
    ] as const) {
      const s = stats(ms.slice(3));
      results.push({ case: name, ...s, limit: 'p95 < 20 ms', ok: s.p95 < 20 ? '✓' : '✗' });
    }
  }

  // --- 2) Rejali o'tishlar: eng sekin so'rov va EXPLAIN ---
  {
    const queries: Array<{ query: string; params: string; duration: number }> = [];
    let capture = false;
    prisma.$on('query' as never, (e: { query: string; params: string; duration: number }) => {
      if (capture) queries.push(e);
    });
    await ensureRuleRows(listRules());
    await prisma.automationRule.updateMany({
      data: { enabled: true, enabledAt: new Date(Date.now() - 30 * 86_400_000) },
    });
    // Ish kuni, 11:00 — oynali qoidalar ham so'rovlarini bajaradi.
    const day = localDate(new Date(), TZ);
    const fixed = zonedTimeToUtc(day, '11:00', TZ);
    const realNow = clock.now;
    const pgc = new pg.Client({ connectionString: DATABASE_URL });
    await pgc.connect();
    await pgc.query("SET TimeZone = 'UTC'");
    for (const def of listRules()) {
      if (!def.run) continue;
      clock.now = () => fixed;
      queries.length = 0;
      capture = true;
      const t = performance.now();
      try {
        await previewRule(def);
      } catch (err) {
        capture = false;
        results.push({
          case: `o'tish: ${def.key}`,
          p50: '-',
          p95: '-',
          max: '-',
          limit: '< 100 ms',
          ok: `✗ ${(err as Error).message.slice(0, 60)}`,
        });
        continue;
      }
      capture = false;
      clock.now = realNow;
      const total = performance.now() - t;
      const reads = queries.filter((q) => /^\s*(SELECT|WITH)/i.test(q.query));
      const slowest = [...reads].sort((a, b) => b.duration - a.duration)[0];
      let seq = '';
      if (slowest) {
        try {
          const params = JSON.parse(slowest.params) as unknown[];
          const plan = await pgc.query(`EXPLAIN ${slowest.query}`, params);
          const text = plan.rows.map((r: Record<string, string>) => r['QUERY PLAN']).join('\n');
          const seqOn = BIG_TABLES.filter((tb) => text.includes(`Seq Scan on "${tb}"`));
          seq = seqOn.length ? ` Seq Scan: ${seqOn.join(',')}` : '';
        } catch {
          seq = ' (EXPLAIN bajarilmadi)';
        }
      }
      const max = slowest?.duration ?? 0;
      results.push({
        case: `o'tish: ${def.key} (${reads.length} so'rov, jami ${Math.round(total)} ms)`,
        p50: '-',
        p95: '-',
        max: `${Math.round(max)} ms`,
        limit: "so'rov < 100 ms",
        ok: max < 100 && !seq ? '✓' : `✗${seq}`,
      });
    }
    clock.now = realNow;
    await pgc.end();
  }

  // --- 3) DELAYED job: vaqti kelgandan harakatgacha ---
  const lag: number[] = [];
  registerRule({
    key: 'zz_perf_delay',
    group: 'LEADS',
    segments: ['RETAIL'],
    mechanism: 'DELAYED',
    defaultEnabled: true,
    onJob(job) {
      lag.push(Date.now() - Number(job.data.due));
      return Promise.resolve();
    },
  });
  await ensureRuleRows(listRules());
  {
    const workers = await startRuleWorkers();
    const N = 300;
    const base = Date.now() + 2000;
    for (let i = 0; i < N; i++) {
      const due = base + (i % 50) * 60;
      await scheduleRuleJob('zz_perf_delay', `d${i}`, new Date(due), { due });
    }
    const until = Date.now() + 30_000;
    while (lag.length < N && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
    await Promise.all(workers.map((w) => w.close()));
    const s = stats(lag.map((x) => x));
    results.push({
      case: `DELAYED job: vaqtidan harakatgacha (${lag.length}/${N})`,
      p50: `${s.p50} ms`,
      p95: `${s.p95} ms`,
      max: `${s.max} ms`,
      limit: 'p95 < 5000 ms',
      ok: s.p95 < 5000 && lag.length === N ? '✓' : '✗',
    });
  }

  // --- 4) 50 000 kechiktirilgan job bilan Redis xotirasi ---
  {
    const q = getNamedQueue(ruleQueueName('zz_perf_delay'));
    await q.obliterate({ force: true });
    const memOf = async () => {
      let bytes = 0;
      let cursor = '0';
      do {
        const [next, keys] = await redis.scan(cursor, 'COUNT', 2000);
        cursor = next;
        if (keys.length) {
          const p = redis.pipeline();
          for (const k of keys) p.memory('USAGE', k);
          const r = await p.exec();
          for (const [, v] of r ?? []) bytes += Number(v ?? 0);
        }
      } while (cursor !== '0');
      return bytes;
    };
    const before = await memOf();
    const far = Date.now() + 86_400_000;
    const ids = await prisma.client.findMany({ select: { id: true }, take: DELAYED_JOBS });
    for (let i = 0; i < DELAYED_JOBS; i += 500) {
      await Promise.all(
        ids.slice(i, i + 500).map((c, j) =>
          scheduleRuleJob('zz_perf_delay', `${c.id}.m${i + j}`, new Date(far + j), {
            clientId: c.id,
            messageId: crypto.randomUUID(),
            at: new Date().toISOString(),
          }),
        ),
      );
    }
    const mb = (await memOf()) - before;
    const mbv = mb / 1024 / 1024;
    results.push({
      case: `Redis: ${DELAYED_JOBS} kechiktirilgan job`,
      p50: '-',
      p95: '-',
      max: `${mbv.toFixed(1)} MB`,
      limit: '< 100 MB',
      ok: mbv < 100 ? '✓' : '✗',
    });
    await q.obliterate({ force: true });
  }

  // --- 5) GET /automation/rules ---
  {
    const supertest = (await import('supertest')).default;
    const { createApp } = await import('../src/app.js');
    const app = createApp();
    const r = await supertest(app)
      .post('/api/v1/auth/login')
      .send({ login: 'perfadmin0', password: 'perf-password', deviceType: 'WEB' });
    if (r.status !== 200) throw new Error(`login: ${r.status}`);
    const token = (r.body as { accessToken: string }).accessToken;
    const auth = { Authorization: `Bearer ${token}` };
    const cold: number[] = [];
    const warm: number[] = [];
    for (let i = 0; i < 23; i++) {
      await invalidatePanel();
      let t = performance.now();
      const a = await supertest(app).get('/api/v1/automation/rules').set(auth);
      cold.push(performance.now() - t);
      if (a.status !== 200) throw new Error(`rules: ${a.status}`);
      t = performance.now();
      await supertest(app).get('/api/v1/automation/rules').set(auth);
      warm.push(performance.now() - t);
    }
    const c = stats(cold.slice(3));
    const w = stats(warm.slice(3));
    results.push({
      case: 'GET /automation/rules (keshsiz)',
      ...c,
      limit: '< 150 ms',
      ok: c.p95 < 150 ? '✓' : '✗',
    });
    results.push({
      case: 'GET /automation/rules (kesh)',
      ...w,
      limit: '< 150 ms',
      ok: w.p95 < 150 ? '✓' : '✗',
    });
  }

  console.table(results);
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  if (results.some((x) => !x.ok.startsWith('✓'))) process.exitCode = 1;
  process.exit();
}

await main();
