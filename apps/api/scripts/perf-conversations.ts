/**
 * 2-modul tezlik mezonlari (2.23 «Tezlik»): katta inbox (standart 100 000 suhbat, 1 000 000 xabar,
 * 30 xodim). Oddiy test to'plamiga kirmaydi (uzoq).
 *
 *   pnpm --filter @azauto/api perf:conversations
 *   PERF_RESEED=1 PERF_CONVS=100000 PERF_MESSAGES=5000000 pnpm --filter @azauto/api perf:conversations
 *
 * Alohida baza (`azauto_perf_conv`) va Redis 13-baza: dev/test bazalariga tegmaydi.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DB = 'azauto_perf_conv';
const DATABASE_URL =
  process.env.PERF_DATABASE_URL ?? `postgresql://postgres:1@localhost:5432/${DB}`;
const CONVS = Number(process.env.PERF_CONVS ?? 100_000);
const MESSAGES = Number(process.env.PERF_MESSAGES ?? 1_000_000);
const HEAVY = 10_000; // bitta mijozda shuncha xabar (tarix sahifasi uchun)
const RUNS = 30;

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL: process.env.PERF_REDIS_URL ?? 'redis://localhost:6379/13',
  NODE_ENV: 'development',
  LOG_LEVEL: 'silent',
  JWT_ACCESS_SECRET: 'perf-access-secret-that-is-long-enough-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  FILES_DIR: process.env.FILES_DIR ?? '/tmp/azauto-perf-files',
  FILE_URL_SECRET: 'perf-file-url-secret-that-is-long-enough-0123456789',
  TEST_CHANNEL_ENABLED: 'true',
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
];

async function seed() {
  const { prisma } = await import('../src/lib/prisma.js');
  const { ensureDefaultStages, listStages } =
    await import('../src/modules/pipeline/pipeline.service.js');
  const { hashPassword } = await import('../src/lib/password.js');
  const { ensureTestChannel } = await import('../src/modules/conversations/accounts.service.js');
  console.log(`Seed: ${CONVS} suhbat, ${MESSAGES} xabar (+${HEAVY} bitta mijozda), 30 xodim…`);
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(`TRUNCATE "Message", "MessageExternalRef", "Conversation", "ClientEvent",
    "Deal", "ClientPhone", "ClientIdentity", "Client", "Session", "User", "PipelineStage",
    "ChannelAccount", "LeadSource", "Intervention", "MessageDraft" RESTART IDENTITY CASCADE`);
  await ensureDefaultStages();
  const stages = (await listStages('RETAIL')).map((s) => s.id);
  const hash = await hashPassword('perf-password');
  await prisma.user.create({
    data: { login: 'perfadmin', name: 'Admin', role: 'ADMIN', passwordHash: hash },
  });
  const ops: string[] = [];
  for (let i = 0; i < 25; i++) {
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
  for (let i = 0; i < 4; i++) {
    await prisma.user.create({
      data: {
        login: `perfwm${i}`,
        name: `Optom ${i}`,
        role: 'WHOLESALE_MANAGER',
        passwordHash: hash,
      },
    });
  }
  const acc = (await ensureTestChannel()).RETAIL!;
  // Mijozlar: 20% mas'ulsiz, qolgani 25 operator orasida.
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Client" (id, number, segment, name, "ownerId", "searchText", "updatedAt")
     SELECT gen_random_uuid(), i, 'RETAIL', f || ' ' || l,
       CASE WHEN i % 5 = 0 THEN NULL ELSE ($1::uuid[])[1 + (i % 25)] END,
       lower(f || ' ' || l) || ' ' || i || ' 99890' || lpad(i::text, 7, '0'), now()
     FROM generate_series(1, ${CONVS}) i,
       LATERAL (SELECT ($2::text[])[1 + (i % ${FIRST.length})] AS f,
                       ($3::text[])[1 + ((i / ${FIRST.length}) % ${LAST.length})] AS l) n`,
    ops,
    FIRST,
    LAST,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Client"', 'number'), ${CONVS})`,
  );
  await prisma.$executeRawUnsafe(`
    INSERT INTO "ClientPhone" (id, "clientId", segment, raw, e164, key, "isPrimary", position)
    SELECT gen_random_uuid(), c.id, 'RETAIL', '90' || lpad(c.number::text, 7, '0'),
      '+99890' || lpad(c.number::text, 7, '0'), '90' || lpad(c.number::text, 7, '0'), true, 0
    FROM "Client" c`);
  await prisma.$executeRawUnsafe(
    `INSERT INTO "ClientIdentity" (id, "clientId", channel, "accountId", "externalId", username, "createdAt")
     SELECT gen_random_uuid(), c.id, 'TEST', $1, 'u' || c.number, 'user' || c.number, now() FROM "Client" c`,
    acc,
  );
  // Faol murojaat: mas'ulsizlarning yarmi UNSORTED; har uchinchisida «javob kerak».
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Deal" (id, number, "clientId", segment, status, "stageId", "needsReply", "lastActivityAt", "updatedAt")
     SELECT gen_random_uuid(), c.number, c.id, 'RETAIL',
       (CASE WHEN c."ownerId" IS NULL AND c.number % 2 = 0 THEN 'UNSORTED' ELSE 'OPEN' END)::"DealStatus",
       CASE WHEN c."ownerId" IS NULL AND c.number % 2 = 0 THEN NULL ELSE ($1::uuid[])[1 + (c.number % 5)] END,
       c.number % 3 = 0, now(), now()
     FROM "Client" c`,
    stages,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Deal"', 'number'), ${CONVS})`,
  );
  // Xabarlar: mijozlar bo'yicha aralash; vaqt — oxirgi ~23 kun ichida; IN/OUT navbatma-navbat.
  const BATCH = 250_000;
  for (let from = 1; from <= MESSAGES; from += BATCH) {
    const to = Math.min(MESSAGES, from + BATCH - 1);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "Message" (id, "clientId", "dealId", segment, direction, type, "authorType", "userId",
         channel, "channelAccountId", "identityId", text, status, "occurredAt", "createdAt", "ownerIdAtReceive")
       SELECT gen_random_uuid(), c.id, d.id, 'RETAIL',
         (CASE WHEN i % 2 = 0 THEN 'IN' ELSE 'OUT' END)::"MessageDirection", 'TEXT',
         (CASE WHEN i % 2 = 0 THEN 'CLIENT' ELSE 'USER' END)::"MessageAuthorType",
         CASE WHEN i % 2 = 0 THEN NULL ELSE c."ownerId" END,
         'TEST', $1::uuid, ci.id, 'Xabar matni ' || i,
         (CASE WHEN i % 2 = 0 THEN NULL ELSE 'SENT' END)::"MessageStatus",
         now() - ((${MESSAGES} - i) * interval '2 seconds'), now() - ((${MESSAGES} - i) * interval '2 seconds'),
         CASE WHEN i % 2 = 0 THEN c."ownerId" END
       FROM generate_series(${from}, ${to}) i
       JOIN "Client" c ON c.number = 1 + (i % ${CONVS})
       JOIN "ClientIdentity" ci ON ci."clientId" = c.id
       LEFT JOIN "Deal" d ON d."clientId" = c.id`,
      acc,
    );
    console.log(`  xabarlar: ${to}`);
  }
  // Og'ir mijoz: 10 000 xabar.
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Message" (id, "clientId", segment, direction, type, "authorType", channel, text, "occurredAt", "createdAt")
     SELECT gen_random_uuid(), c.id, 'RETAIL', 'IN', 'TEXT', 'CLIENT', 'TEST', 'Og''ir ' || i,
       now() - (i * interval '1 minute'), now()
     FROM generate_series(1, ${HEAVY}) i, "Client" c WHERE c.number = 1`,
  );
  // Suhbat qatorlari: oxirgi IN/OUT xabardan (`recomputeConversation` bilan bir xil natija).
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Conversation" ("clientId", segment, "ownerId", "isDeleted", "activeDealId", "activeDealStatus",
      "needsReply", "unreadCount", channels, "lastMessageId", "lastMessageAt", "lastMessageType",
      "lastMessagePreview", "lastMessageDirection", "lastMessageAuthorType", "lastMessageChannel",
      "lastMessageStatus", "lastInboundAt", "updatedAt")
    SELECT DISTINCT ON (m."clientId") m."clientId", c.segment, c."ownerId", false, d.id, d.status,
      d."needsReply", CASE WHEN m.direction = 'IN' THEN 1 + c.number % 3 ELSE 0 END, ARRAY['TEST']::"Channel"[],
      m.id, m."occurredAt", m.type, left(m.text, 120), m.direction, m."authorType", m.channel, m.status,
      m."occurredAt", now()
    FROM "Message" m JOIN "Client" c ON c.id = m."clientId"
    LEFT JOIN "Deal" d ON d."clientId" = c.id AND d.status IN ('UNSORTED','OPEN','SPAM')
    ORDER BY m."clientId", m."occurredAt" DESC, m.id DESC`);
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
  if (created || process.env.PERF_RESEED || (await prisma.conversation.count()) < CONVS)
    await seed();

  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../src/app.js');
  const { closeAllRedis, redis } = await import('../src/lib/redis.js');
  const { closeQueues, getQueue, QUEUES } = await import('../src/lib/queue.js');
  const { registerConversations } =
    await import('../src/modules/conversations/conversations.listeners.js');
  const { processInboundEvent } = await import('../src/modules/conversations/inbound.js');
  const { enqueueOutbound } = await import('../src/modules/conversations/outbound.js');
  const { startConversationWorkers } = await import('../src/jobs/conversations.js');
  registerConversations();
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
  const opUser = await prisma.user.findFirstOrThrow({ where: { login: 'perfop3' } });
  const [cnt] = await prisma.$queryRaw<Array<{ convs: number; messages: number }>>`
    SELECT (SELECT count(*)::int FROM "Conversation") AS convs, (SELECT count(*)::int FROM "Message") AS messages`;
  console.log('Baza:', cnt);

  const get = (path: string, token: string) =>
    supertest(app).get(path).set('Authorization', `Bearer ${token}`);
  const p2 = async (path: string, token: string) => {
    const r = await get(path, token);
    return `${path}${path.includes('?') ? '&' : '?'}cursor=${(r.body as { nextCursor: string }).nextCursor}`;
  };
  const heavy = (await prisma.client.findFirstOrThrow({ where: { number: 1 } })).id;
  const typical = (await prisma.client.findFirstOrThrow({ where: { number: 4242 } })).id;
  const cases: Array<{ name: string; path: string; token: string; limit: number }> = [
    { name: 'Inbox admin, 1-sahifa', path: '/api/v1/conversations', token: admin, limit: 150 },
    {
      name: 'Inbox admin, 2-sahifa',
      path: await p2('/api/v1/conversations', admin),
      token: admin,
      limit: 150,
    },
    { name: 'Inbox operator, 1-sahifa', path: '/api/v1/conversations', token: op, limit: 150 },
    {
      name: 'Inbox operator, 2-sahifa',
      path: await p2('/api/v1/conversations', op),
      token: op,
      limit: 150,
    },
    {
      name: 'Inbox operator, Javobsiz',
      path: '/api/v1/conversations?filter=NEEDS_REPLY',
      token: op,
      limit: 150,
    },
    {
      name: 'Inbox admin, Yangi (UNSORTED)',
      path: '/api/v1/conversations?filter=UNSORTED',
      token: admin,
      limit: 150,
    },
    {
      name: 'Inbox admin, q=karimov',
      path: '/api/v1/conversations?q=karimov',
      token: admin,
      limit: 150,
    },
    {
      name: 'Inbox operator, q=4567 (telefon)',
      path: '/api/v1/conversations?q=4567',
      token: op,
      limit: 150,
    },
    { name: 'Sonlar (admin)', path: '/api/v1/conversations/counts', token: admin, limit: 50 },
    { name: 'Sonlar (operator)', path: '/api/v1/conversations/counts', token: op, limit: 50 },
    {
      name: 'Tarix 50 ta (oddiy mijoz)',
      path: `/api/v1/conversations/${typical}/messages`,
      token: admin,
      limit: 50,
    },
    {
      name: `Tarix 50 ta (${HEAVY} xabarli)`,
      path: `/api/v1/conversations/${heavy}/messages`,
      token: admin,
      limit: 50,
    },
    { name: "Tarix around (og'ir mijoz)", path: '', token: admin, limit: 50 },
  ];
  const mid = await prisma.message.findFirstOrThrow({
    where: { clientId: heavy, text: "Og'ir 5000" },
  });
  cases.at(-1)!.path = `/api/v1/conversations/${heavy}/messages?around=${mid.id}`;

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

  // POST …/messages (adapter vaqtisiz: worker ishlamaydi, faqat API).
  {
    const own = await prisma.client.findMany({
      where: { ownerId: opUser.id },
      take: RUNS + 3,
      select: { id: true },
    });
    const ms: number[] = [];
    for (const [i, c] of own.entries()) {
      const t = performance.now();
      const r = await supertest(app)
        .post(`/api/v1/conversations/${c.id}/messages`)
        .set('Authorization', `Bearer ${op}`)
        .send({
          clientMessageId: randomUUID(),
          mode: 'MESSAGE',
          text: 'Perf javob',
          expectedOwnerId: opUser.id,
        });
      if (i >= 3) ms.push(performance.now() - t);
      if (r.status !== 201) throw new Error(`POST: ${r.status} ${JSON.stringify(r.body)}`);
    }
    const s = stats(ms);
    results.push({
      case: 'POST …/messages (adapter vaqtisiz)',
      ...s,
      limit: 120,
      ok: s.p95 < 120 ? '✓' : '✗',
    });
  }

  // processInboundEvent (mavjud profil, yangi xabar).
  {
    const acc = (
      await prisma.channelAccount.findFirstOrThrow({
        where: { channel: 'TEST', externalAccountId: 'test-retail' },
      })
    ).id;
    const ms: number[] = [];
    for (let i = 0; i < RUNS + 3; i++) {
      const t = performance.now();
      await processInboundEvent(acc, {
        kind: 'message',
        externalId: `perf-in-${randomUUID()}`,
        at: new Date(),
        from: { externalId: `u${1000 + i}` },
        type: 'TEXT',
        text: 'Perf kiruvchi',
      });
      if (i >= 3) ms.push(performance.now() - t);
    }
    const s = stats(ms);
    results.push({
      case: 'processInboundEvent (1 hodisa)',
      ...s,
      limit: 150,
      ok: s.p95 < 150 ? '✓' : '✗',
    });
  }

  // 1000 xabar bitta worker'da (concurrency 20) 10 s ichida SENT.
  {
    await getQueue(QUEUES.outbound).obliterate({ force: true });
    await prisma.$executeRawUnsafe(
      `UPDATE "Message" SET status = 'FAILED' WHERE status = 'QUEUED'`,
    );
    const acc = (
      await prisma.channelAccount.findFirstOrThrow({
        where: { channel: 'TEST', externalAccountId: 'test-retail' },
      })
    ).id;
    const targets = await prisma.$queryRaw<Array<{ clientId: string; identityId: string }>>`
      SELECT c.id AS "clientId", ci.id AS "identityId" FROM "Client" c
      JOIN "ClientIdentity" ci ON ci."clientId" = c.id
      WHERE c.number BETWEEN 20001 AND 21000`;
    // Oyna ochiq bo'lishi uchun har profilga yangi kiruvchi.
    await prisma.$executeRawUnsafe(
      `INSERT INTO "Message" (id, "clientId", segment, direction, type, "authorType", channel, "channelAccountId", "identityId", text, "occurredAt")
       SELECT gen_random_uuid(), c.id, 'RETAIL', 'IN', 'TEXT', 'CLIENT', 'TEST', $1::uuid, ci.id, 'oyna', now() - interval '1 minute'
       FROM "Client" c JOIN "ClientIdentity" ci ON ci."clientId" = c.id WHERE c.number BETWEEN 20001 AND 21000`,
      acc,
    );
    const batches: Array<{ batchId: string; clientId: string }> = [];
    const rows = targets.map((t) => {
      const batchId = randomUUID();
      batches.push({ batchId, clientId: t.clientId });
      return {
        clientId: t.clientId,
        segment: 'RETAIL' as const,
        direction: 'OUT' as const,
        type: 'TEXT' as const,
        authorType: 'AUTO' as const,
        channel: 'TEST' as const,
        channelAccountId: acc,
        identityId: t.identityId,
        text: 'Ommaviy',
        batchId,
        status: 'QUEUED' as const,
        occurredAt: new Date(),
      };
    });
    await prisma.message.createMany({ data: rows });
    for (const b of batches) await enqueueOutbound(b.batchId, b.clientId);
    const t = performance.now();
    const workers = startConversationWorkers({ outboundConcurrency: 20, maintenance: false });
    for (;;) {
      const left = await prisma.message.count({
        where: { status: 'QUEUED', batchId: { in: batches.map((b) => b.batchId) } },
      });
      if (!left) break;
      if (performance.now() - t > 60_000) throw new Error(`1000 xabar: ${left} ta qoldi`);
      await new Promise((r) => setTimeout(r, 100));
    }
    const sec = (performance.now() - t) / 1000;
    const sent = await prisma.message.count({
      where: { status: 'SENT', batchId: { in: batches.map((b) => b.batchId) } },
    });
    results.push({
      case: `1000 xabar → SENT (concurrency 20), ${sent} SENT`,
      p50: '-',
      p95: `${sec.toFixed(1)} s`,
      max: '-',
      limit: '10 s',
      ok: sec < 10 && sent === 1000 ? '✓' : '✗',
    });
    await Promise.all(workers.map((w) => w.close()));
  }

  console.table(results);
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  if (results.some((r) => r.ok !== '✓')) process.exitCode = 1;
}

await main();
