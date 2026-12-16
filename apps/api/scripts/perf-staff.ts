/**
 * 5-modul tezlik mezonlari (5.24 «Tezlik»): 100 xodim, 500 000 xabar, 100 000 vazifa,
 * 50 000 buyurtma. Oddiy test to'plamiga kirmaydi (uzoq).
 *
 *   pnpm --filter @azauto/api perf:staff
 *   PERF_RESEED=1 pnpm --filter @azauto/api perf:staff
 *
 * Alohida baza (`azauto_perf_m5`) va Redis 8-baza: dev/test bazalariga tegmaydi.
 */
import { execFileSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DB = 'azauto_perf_m5';
const DATABASE_URL =
  process.env.PERF_DATABASE_URL ?? `postgresql://postgres:1@localhost:5432/${DB}`;
const REDIS_DB = process.env.PERF_REDIS_DB ?? '8';
const MESSAGES = 500_000;
const TASKS = 100_000;
const ORDERS = 50_000;
const CLIENTS = 20_000;
const RUNS = 30;

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL: process.env.PERF_REDIS_URL ?? `redis://localhost:6379/${REDIS_DB}`,
  // `test` rejimida Prisma har so'rovni `queryStats.count` ga sanaydi (N+1 va «bazaga murojaat yo'q»).
  NODE_ENV: 'test',
  LOG_LEVEL: process.env.PERF_LOG_LEVEL ?? 'silent',
  JWT_ACCESS_SECRET: 'perf-access-secret-that-is-long-enough-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  FILES_DIR: process.env.FILES_DIR ?? '/tmp/azauto-perf-m5-files',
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

/** 09:00–13:00 va 14:00–18:00 daqiqalari yoqilgan bit satri. */
function dayBits(): string {
  let s = '';
  for (let i = 0; i < 1440; i++) s += (i >= 540 && i < 780) || (i >= 840 && i < 1080) ? '1' : '0';
  return s;
}

async function seed(today: string) {
  const { prisma } = await import('../src/lib/prisma.js');
  const { hashPassword } = await import('../src/lib/password.js');
  const { addDays } = await import('../src/lib/time.js');
  console.log(`Seed: 100 xodim, ${MESSAGES} xabar, ${TASKS} vazifa, ${ORDERS} buyurtma…`);
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(`TRUNCATE "ActivityBucket", "AttendanceMark", "WorkScheduleVersion",
    "DayOff", "PayrollFine", "PayrollAdjustment", "PayrollClosure", "LearnedOfficeNetwork",
    "Message", "Task", "OrderItem", "Order", "Product", "Brand", "Client", "Session", "User", "Setting"
    RESTART IDENTITY CASCADE`);
  const hash = await hashPassword('perf-password');
  await prisma.user.create({
    data: { login: 'perfadmin', name: 'Admin', role: 'ADMIN', passwordHash: hash },
  });
  const roles: Array<['OPERATOR' | 'WHOLESALE_MANAGER' | 'MASTER' | 'COURIER', number]> = [
    ['OPERATOR', 20],
    ['WHOLESALE_MANAGER', 70],
    ['MASTER', 5],
    ['COURIER', 5],
  ];
  for (const [role, n] of roles) {
    for (let i = 0; i < n; i++) {
      await prisma.user.create({
        data: {
          login: `perf${role.toLowerCase()}${i}`,
          name: `${role} ${i}`,
          role,
          passwordHash: hash,
        },
      });
    }
  }
  const validFrom = addDays(today, -120);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "WorkScheduleVersion" (id, "userId", "validFrom", active, "startTime", "endTime",
      "salaryUzs", "weeklyDaysOff", version, "createdAt")
    SELECT gen_random_uuid(), id, '${validFrom}'::date, true, '09:00', '19:00', 6000000, '{7}', 1, now()
    FROM "User" WHERE role <> 'ADMIN'`);
  const ops = (
    await prisma.user.findMany({ where: { role: 'OPERATOR' }, orderBy: { login: 'asc' } })
  ).map((u) => u.id);
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Client" (id, number, segment, name, "ownerId", "searchText", "updatedAt")
     SELECT gen_random_uuid(), i, 'RETAIL', 'Mijoz ' || i, ($1::uuid[])[1 + (i % 20)], 'mijoz ' || i, now()
     FROM generate_series(1, ${CLIENTS}) i`,
    ops,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Client"', 'number'), ${CLIENTS})`,
  );
  // Xabarlar: yarmi kiruvchi (kelgan paytdagi mas'ul bilan), yarmi javob; oxirgi 90 kun.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Message" (id, "clientId", segment, direction, type, "authorType", "ownerIdAtReceive",
      "occurredAt", "createdAt")
    SELECT gen_random_uuid(), c.id, 'RETAIL',
      (CASE WHEN g.i % 2 = 0 THEN 'IN' ELSE 'OUT' END)::"MessageDirection", 'TEXT',
      (CASE WHEN g.i % 2 = 0 THEN 'CLIENT' ELSE 'USER' END)::"MessageAuthorType",
      CASE WHEN g.i % 2 = 0 THEN c."ownerId" END,
      now() - ((g.i / 2) % 129600) * interval '1 minute' + (g.i % 2) * interval '7 minute',
      now() - ((g.i / 2) % 129600) * interval '1 minute' + (g.i % 2) * interval '7 minute'
    FROM generate_series(1, ${MESSAGES}) g(i)
    JOIN "Client" c ON c.number = 1 + ((g.i / 2) % ${CLIENTS})`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Task" (id, segment, "clientId", "ownerId", type, "dueAt", origin, "createdByType",
      status, "completedAt", "penaltyEligible", "updatedAt")
    SELECT gen_random_uuid(), 'RETAIL', c.id, c."ownerId", 'COMPLAINT',
      now() - (g.i % 129600) * interval '1 minute', 'MANUAL', 'USER',
      (CASE WHEN g.i % 3 = 0 THEN 'OPEN' ELSE 'DONE' END)::"TaskStatus",
      CASE WHEN g.i % 3 = 0 THEN NULL ELSE now() - (g.i % 129600) * interval '1 minute' + interval '30 hour' END,
      g.i % 2 = 0, now()
    FROM generate_series(1, ${TASKS}) g(i)
    JOIN "Client" c ON c.number = 1 + (g.i % ${CLIENTS})`);
  const brands = [];
  for (let i = 0; i < 5; i++)
    brands.push(await prisma.brand.create({ data: { name: `BRAND${i}` } }));
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Product" (id, code, name, "brandId", "updatedAt")
     SELECT gen_random_uuid(), 'P' || i, 'Tovar ' || i, ($1::uuid[])[1 + (i % 5)], now()
     FROM generate_series(1, 1000) i`,
    brands.map((b) => b.id),
  );
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Order" (id, number, segment, status, "clientId", "sellerId", rate, "rateSource",
      "totalUzs", "paidUzs", "acceptedUzs", "createdAt", "updatedAt")
    SELECT gen_random_uuid(), g.i, 'RETAIL',
      (CASE WHEN g.i % 5 = 0 THEN 'NEW' ELSE 'CONFIRMED' END)::"OrderStatus",
      c.id, c."ownerId", 12100, 'SETTING', 300000, 300000, 270000,
      now() - (g.i % 129600) * interval '1 minute', now()
    FROM generate_series(1, ${ORDERS}) g(i)
    JOIN "Client" c ON c.number = 1 + ((g.i * 7) % ${CLIENTS})`);
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Order"', 'number'), ${ORDERS})`,
  );
  await prisma.$executeRawUnsafe(`
    INSERT INTO "OrderItem" (id, "orderId", position, "productId", "productCode", name, unit, quantity,
      "unitPriceUzs", "listPriceUzs", "priceSource", "priceOriginal", "priceCurrency", "lineTotalUzs",
      "brandId", "brandName")
    SELECT gen_random_uuid(), o.id, k.k, p.id, p.code, p.name, 'dona', 1, 150000, 150000, 'RETAIL',
      150000, 'UZS', 150000, p."brandId", b.name
    FROM "Order" o CROSS JOIN (VALUES (0), (1)) k(k)
    JOIN "Product" p ON p.code = 'P' || (1 + (o.number * 2 + k.k) % 1000)
    JOIN "Brand" b ON b.id = p."brandId"`);
  await prisma.setting.create({
    data: {
      key: 'payroll.brandRates',
      scope: 'GLOBAL',
      value: brands.slice(0, 3).map((b, i) => ({ brandId: b.id, percent: String(i + 1) })),
    },
  });
  // Faollik va belgilar: 100 xodim × 60 kun.
  const bits = dayBits();
  await prisma.$executeRawUnsafe(`
    INSERT INTO "ActivityBucket" ("userId", date, kind, "sourceKey", "deviceType", minutes, "inZone",
      "zoneReason", frozen, "updatedAt")
    SELECT u.id, d::date, k.kind::"ActivityKind", k.src, 'WEB', '${bits}'::bit(1440), k.z,
      k.r::"ZoneReason", d::date < '${today}'::date, now()
    FROM "User" u CROSS JOIN generate_series('${addDays(today, -60)}'::date, '${today}'::date, '1 day') d
    CROSS JOIN (VALUES ('REQUEST', '10.0.0.5', true, 'CONFIGURED_NETWORK'), ('MESSAGE', 'msg', NULL, NULL),
      ('GPS', 'gps', true, 'GPS')) k(kind, src, z, r)
    WHERE u.role <> 'ADMIN' AND extract(isodow FROM d) <> 7`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "AttendanceMark" (id, "userId", date, at, kind, method, "createdAt")
    SELECT gen_random_uuid(), u.id, d::date, d + interval '4 hour', 'IN', 'AUTO_NETWORK', now()
    FROM "User" u CROSS JOIN generate_series('${addDays(today, -60)}'::date, '${today}'::date, '1 day') d
    WHERE u.role <> 'ADMIN' AND extract(isodow FROM d) <> 7`);
  await prisma.$executeRawUnsafe('VACUUM ANALYZE');
  console.log(`Seed tayyor: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

function stats(ms: number[]) {
  const s = [...ms].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
  const r = (x: number) => (x < 10 ? Math.round(x * 1000) / 1000 : Math.round(x));
  return { p50: r(q(0.5)), p95: r(q(0.95)), p99: r(q(0.99)), max: r(s.at(-1)!) };
}

async function main() {
  const created = await ensureDatabase();
  migrate();
  const { prisma, queryStats } = await import('../src/lib/prisma.js');
  const { localDate } = await import('../src/lib/time.js');
  const today = localDate(new Date(), 'Asia/Tashkent');
  const month = today.slice(0, 7);
  if (created || process.env.PERF_RESEED || (await prisma.message.count()) < MESSAGES) {
    await seed(today);
  }
  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../src/app.js');
  const { closeAllRedis, redis } = await import('../src/lib/redis.js');
  const { closeQueues } = await import('../src/lib/queue.js');
  const { registerListeners } = await import('../src/modules/listeners.js');
  const { trackActivity, flushActivity, writeActivity, resetActivityLru } =
    await import('../src/modules/staff/activity.js');
  const { filterOnShift } = await import('../src/modules/staff/schedule.service.js');
  const { scheduleCache } = await import('../src/modules/staff/schedule.cache.js');
  const { settingsStore } = await import('../src/modules/settings/settings.service.js');
  registerListeners();
  await redis.flushdb();
  settingsStore.invalidateLocal();
  scheduleCache.invalidateLocal();
  const app = createApp();
  const login = async (l: string) => {
    const r = await supertest(app)
      .post('/api/v1/auth/login')
      .send({ login: l, password: 'perf-password', deviceType: 'WEB' });
    if (r.status !== 200) throw new Error(`login ${l}: ${r.status}`);
    return (r.body as { accessToken: string }).accessToken;
  };
  const admin = await login('perfadmin');
  const op0 = await prisma.user.findFirstOrThrow({ where: { login: 'perfoperator0' } });
  const get = (path: string, token: string) =>
    supertest(app).get(path).set('Authorization', `Bearer ${token}`);
  /** Oraliqdagi bazaga so'rovlar soni (Prisma `query` hodisasi bo'yicha). */
  const countQueries = async (fn: () => Promise<unknown>) => {
    const a = queryStats.count;
    await fn();
    await new Promise((r) => setTimeout(r, 50));
    return queryStats.count - a;
  };

  const results: Array<Record<string, unknown>> = [];
  const push = (
    name: string,
    s: ReturnType<typeof stats>,
    limit: number,
    key: 'p95' | 'p99' = 'p95',
  ) =>
    results.push({
      case: name,
      ...s,
      limit: `${key} < ${limit} ms`,
      ok: s[key] < limit ? '✓' : '✗',
    });

  // 1. trackActivity: so'rov yo'lidagi qo'shimcha vaqt, bazaga murojaat yo'q.
  {
    const users = await prisma.user.findMany({ where: { role: { not: 'ADMIN' } } });
    await scheduleCache.get();
    await settingsStore.get('company.timezone', 'RETAIL');
    const ms: number[] = [];
    const raw = await countQueries(async () => {
      const writes: Promise<void>[] = [];
      for (let i = 0; i < 5000; i++) {
        const u = users[i % users.length]!;
        const req = {
          ctx: { userId: u.id, role: u.role, ip: `10.1.${i % 50}.${i % 200}`, deviceType: 'WEB' },
          method: 'POST',
          originalUrl: '/api/v1/orders',
          url: '/api/v1/orders',
          get: () => undefined,
        };
        const res = new EventEmitter();
        const t = performance.now();
        trackActivity(req as never, res as never, () => undefined);
        res.emit('finish');
        ms.push(performance.now() - t);
        if (i % 100 === 0) {
          writes.push(
            writeActivity({ userId: u.id, at: new Date(), kind: 'REQUEST', sourceKey: 'x' }),
          );
        }
      }
      await Promise.all(writes);
    });
    const dbq = raw;
    push(`trackActivity (5000 so'rov), bazaga so'rov: ${dbq}`, stats(ms), 1, 'p99');
    if (dbq > 0) results.at(-1)!.ok = '✗';
    // Redis yozuvining o'zi (javobdan keyin, fon).
    resetActivityLru();
    const ws: number[] = [];
    for (let i = 0; i < 1000; i++) {
      const u = users[i % users.length]!;
      const t = performance.now();
      await writeActivity({
        userId: u.id,
        at: new Date(),
        kind: 'REQUEST',
        sourceKey: `10.9.${i}.1`,
        deviceType: 'WEB',
      });
      ws.push(performance.now() - t);
    }
    results.push({
      case: "  (ma'lumot) Redis pipeline yozuvi, javobdan keyin",
      ...stats(ws),
      limit: '-',
      ok: '-',
    });
  }

  // 2. Flush: 100 xodim, 1 000 iflos kalit.
  {
    const users = await prisma.user.findMany({ where: { role: { not: 'ADMIN' } } });
    const runs: number[] = [];
    for (let r = 0; r < 5; r++) {
      await flushActivity();
      resetActivityLru();
      for (const u of users) {
        for (let k = 0; k < 10; k++) {
          await writeActivity({
            userId: u.id,
            at: new Date(),
            kind: 'REQUEST',
            sourceKey: `172.16.${r}.${k}`,
            deviceType: 'WEB',
          });
        }
      }
      const n = await redis.scard('act:dirty');
      const t = performance.now();
      const out = await flushActivity();
      runs.push(performance.now() - t);
      if (out.keys !== n || n !== 1000) throw new Error(`flush: ${out.keys} / ${n}`);
    }
    push('Flush: 100 xodim, 1 000 iflos kalit', stats(runs), 300);
  }

  // 3. filterOnShift 100 xodim (issiq kesh).
  {
    const ids = (await prisma.user.findMany({ where: { role: { not: 'ADMIN' } } })).map(
      (u) => u.id,
    );
    await filterOnShift(ids);
    const ms: number[] = [];
    for (let i = 0; i < 2000; i++) {
      const t = performance.now();
      await filterOnShift(ids);
      ms.push(performance.now() - t);
    }
    push('filterOnShift 100 xodim (issiq kesh)', stats(ms), 1, 'p95');
  }

  const timeGet = async (
    name: string,
    path: string,
    limit: number,
    before?: () => Promise<unknown>,
  ) => {
    for (let i = 0; i < 3; i++) {
      await before?.();
      await get(path, admin);
    }
    const ms: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      await before?.();
      const t = performance.now();
      const r = await get(path, admin);
      ms.push(performance.now() - t);
      if (r.status !== 200) throw new Error(`${name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    push(name, stats(ms), limit);
  };
  const cold = () => redis.incr('payroll:gen:all');

  // 4. Kunma-kun (bir oy).
  await timeGet(
    'Kunma-kun (bir oy)',
    `/api/v1/attendance/days?userId=${op0.id}&month=${month}`,
    150,
  );
  // 5. Bitta oylik kartasi.
  await timeGet(
    'Oylik kartasi, sovuq (500k xabar, 100k vazifa, 50k buyurtma)',
    `/api/v1/payroll/${op0.id}?month=${month}`,
    500,
    cold,
  );
  await timeGet('Oylik kartasi, keshdan', `/api/v1/payroll/${op0.id}?month=${month}`, 30);
  // 6. Ro'yxat: 30 xodim (RETAIL: 20 operator + 5 usta + 5 kuryer).
  await timeGet("Oylik ro'yxati (30 xodim), sovuq", `/api/v1/payroll?month=${month}`, 2000, cold);
  await timeGet("Oylik ro'yxati (30 xodim), keshdan", `/api/v1/payroll?month=${month}`, 150);
  // So'rovlar soni xodim soniga bog'liq emas: 30 va 20 xodim (10 operator yashirin).
  const queriesFor = async () => {
    await cold();
    await get(`/api/v1/payroll?month=${month}`, admin); // jadval keshi va sozlamalar isiydi
    await cold();
    return await countQueries(() => get(`/api/v1/payroll?month=${month}`, admin));
  };
  const q30 = await queriesFor();
  const hide = (await prisma.user.findMany({ where: { role: 'OPERATOR' }, take: 10 })).map(
    (u) => u.id,
  );
  await prisma.setting.upsert({
    where: { key_scope: { key: 'staff.hiddenUserIds', scope: 'GLOBAL' } },
    create: { key: 'staff.hiddenUserIds', scope: 'GLOBAL', value: hide },
    update: { value: hide },
  });
  settingsStore.invalidateLocal();
  const q20 = await queriesFor();
  await prisma.setting.deleteMany({ where: { key: 'staff.hiddenUserIds' } });
  settingsStore.invalidateLocal();
  results.push({
    case: `N+1 yo'q: so'rovlar 30 xodim → ${q30}, 20 xodim → ${q20}`,
    p50: '-',
    p95: '-',
    p99: '-',
    max: '-',
    limit: 'teng',
    ok: q30 === q20 ? '✓' : '✗',
  });

  console.table(results);
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  if (results.some((r) => r.ok === '✗')) process.exitCode = 1;
}

await main();
