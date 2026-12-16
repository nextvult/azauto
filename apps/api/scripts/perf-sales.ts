/**
 * 4-modul tezlik mezonlari (4.24 «Tezlik»): 50 000 tovar, 200 000 dona va 20 000 optom buyurtma.
 * Oddiy test to'plamiga kirmaydi (uzoq).
 *
 *   pnpm --filter @azauto/api perf:sales
 *   PERF_RESEED=1 pnpm --filter @azauto/api perf:sales
 *
 * Alohida baza (`azauto_perf_sales`) va Redis 13-baza: dev/test bazalariga tegmaydi.
 * PDF uchun Chromium kerak (`PDF_CHROMIUM_PATH` yoki PATH / nix store'dan topiladi).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DB = 'azauto_perf_sales';
const DATABASE_URL =
  process.env.PERF_DATABASE_URL ?? `postgresql://postgres:1@localhost:5432/${DB}`;
const PRODUCTS = 50_000;
const ORDERS = 200_000;
const WHOLESALE = 20_000;
const CLIENTS = 40_000;
const RUNS = 30;

function findChromium(): string | undefined {
  if (process.env.PDF_CHROMIUM_PATH) return process.env.PDF_CHROMIUM_PATH;
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    for (const n of ['chromium', 'chromium-browser', 'google-chrome']) {
      if (dir && existsSync(join(dir, n))) return join(dir, n);
    }
  }
  if (existsSync('/nix/store')) {
    const hit = readdirSync('/nix/store').find(
      (d) => /-chromium-\d/.test(d) && existsSync(join('/nix/store', d, 'bin/chromium')),
    );
    if (hit) return join('/nix/store', hit, 'bin/chromium');
  }
  return undefined;
}
const CHROMIUM = findChromium();

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL: process.env.PERF_REDIS_URL ?? 'redis://localhost:6379/13',
  NODE_ENV: 'development',
  LOG_LEVEL: process.env.PERF_LOG_LEVEL ?? 'silent',
  JWT_ACCESS_SECRET: 'perf-access-secret-that-is-long-enough-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  FILES_DIR: process.env.FILES_DIR ?? '/tmp/azauto-perf-files',
  FILE_URL_SECRET: 'perf-file-url-secret-that-is-long-enough-0123456789',
  VAPID_PUBLIC_KEY:
    'BEXgQ3z1eiNYQalKhSehUxnN5rbFCcNglTN851-hj0XUT9obaribNg4bAHOMmvE6wqUycQKhPuTkTr1OCA9VAP4',
  VAPID_PRIVATE_KEY: 'KfArqM85ozbuD9NT7mEuDBCwgNBc5ew08JXONJLEQ1o',
  VAPID_SUBJECT: 'mailto:perf@example.com',
  ...(CHROMIUM ? { PDF_CHROMIUM_PATH: CHROMIUM } : {}),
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

const NAMES = ['Kolodka', 'Disk tormoz', 'Moy filtri', 'Havo filtri', 'Svecha', 'Amortizator'];
const CARS = ['Chevrolet Cobalt', 'Chevrolet Nexia', 'Chevrolet Malibu', 'Chevrolet Gentra'];

async function seed() {
  const { prisma } = await import('../src/lib/prisma.js');
  const { ensureDefaultStages } = await import('../src/modules/pipeline/pipeline.service.js');
  const { ensureDefaultWarehouse } = await import('../src/modules/sales/catalog.service.js');
  const { productCodeKey, productSearchKey } =
    await import('../src/modules/sales/products.service.js');
  const { hashPassword } = await import('../src/lib/password.js');
  console.log(
    `Seed: ${PRODUCTS} tovar, ${ORDERS} dona + ${WHOLESALE} optom buyurtma, ${CLIENTS} mijoz…`,
  );
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(`TRUNCATE "OrderPayment", "OrderItem", "Order", "StockMovement",
    "ProductStock", "ProductPrice", "ProductFit", "Product", "Brand", "Warehouse", "ClientEvent",
    "Deal", "ClientPhone", "Client", "Session", "User", "PipelineStage", "Task"
    RESTART IDENTITY CASCADE`);
  await ensureDefaultStages();
  const wh = await ensureDefaultWarehouse();
  const hash = await hashPassword('perf-password');
  const admin = await prisma.user.create({
    data: { login: 'perfadmin', name: 'Admin', role: 'ADMIN', passwordHash: hash },
  });
  await prisma.user.create({
    data: { login: 'perfwm', name: 'Optom', role: 'WHOLESALE_MANAGER', passwordHash: hash },
  });
  const ops: string[] = [];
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
  const brands = [];
  for (let i = 0; i < 5; i++) {
    brands.push(await prisma.brand.create({ data: { name: `BRAND${i}` } }));
  }
  // Tovarlar: kalitlar JS'da (servisdagi bilan bir xil).
  for (let b = 0; b < PRODUCTS; b += 5000) {
    const rows = [];
    for (let i = b; i < Math.min(PRODUCTS, b + 5000); i++) {
      const code = `P${String(i).padStart(6, '0')}`;
      const cat = `D${1000 + (i % 9000)}`;
      const brand = brands[i % 5]!;
      const name = `${NAMES[i % NAMES.length]} ${i}`;
      const car = CARS[i % CARS.length]!;
      rows.push({
        code,
        catalogNumber: cat,
        name,
        brandId: brand.id,
        retailPrice: String(50_000 + (i % 200) * 1000),
        wholesalePriceUsd: String(4 + (i % 50)),
        costPrice: String(30_000 + (i % 200) * 500),
        quality: i % 3 ? 'OEM' : 'Analog',
        stockTotal: '100',
        searchText: productSearchKey(code, cat, name, brand.name, car),
        codeKey: productCodeKey(code, cat),
        catalogNormalized: cat,
      });
    }
    await prisma.product.createMany({ data: rows });
  }
  await prisma.$executeRawUnsafe(
    `INSERT INTO "ProductStock" ("productId", "warehouseId", quantity, reserved, "updatedAt")
     SELECT id, $1::uuid, 100, 0, now() FROM "Product"`,
    wh.id,
  );
  // Mijozlar: 90% dona, 10% optom; har biriga telefon.
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Client" (id, number, segment, name, "ownerId", "searchText", "updatedAt")
     SELECT gen_random_uuid(), i, (CASE WHEN i % 10 = 0 THEN 'WHOLESALE' ELSE 'RETAIL' END)::"Segment",
       'Mijoz ' || i, ($1::uuid[])[1 + (i % 10)], 'mijoz ' || i, now()
     FROM generate_series(1, ${CLIENTS}) i`,
    ops,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Client"', 'number'), ${CLIENTS})`,
  );
  await prisma.$executeRawUnsafe(
    `INSERT INTO "ClientPhone" (id, "clientId", segment, raw, e164, key, "isPrimary")
     SELECT gen_random_uuid(), id, segment, '+99890' || lpad(number::text, 7, '0'),
       '+99890' || lpad(number::text, 7, '0'), '99890' || lpad(number::text, 7, '0'), true
     FROM "Client"`,
  );
  // Buyurtmalar: dona — 2 qator + 1 to'lov; optom — bosqichlar bo'yicha.
  await prisma.$executeRawUnsafe(
    `
    INSERT INTO "Order" (id, number, segment, status, "wholesaleStage", "wholesaleStageChangedAt", "clientId", "sellerId",
      "createdById", "warehouseId", rate, "rateSource", "totalUzs", "paidUzs", "acceptedUzs",
      "itemsQuantity", "itemsSummary", "createdAt", "updatedAt", "deliveredAt")
    SELECT gen_random_uuid(), g.i,
      (CASE WHEN g.i <= ${ORDERS} THEN 'RETAIL' ELSE 'WHOLESALE' END)::"Segment",
      (CASE WHEN g.i <= ${ORDERS} AND g.i % 3 = 0 THEN 'DELIVERED'
            WHEN g.i <= ${ORDERS} AND g.i % 17 = 0 THEN 'CANCELLED' ELSE 'NEW' END)::"OrderStatus",
      (CASE WHEN g.i > ${ORDERS} THEN (ARRAY['LIST_RECEIVED','PICKING','READY','SHIPPED','PAID'])[1 + g.i % 5] END)::"WholesaleStage",
      CASE WHEN g.i > ${ORDERS} THEN now() - (g.i % 5000) * interval '1 minute' END,
      c.id, c."ownerId", c."ownerId", $1::uuid, 12500, 'MANUAL', 150000, 150000,
      CASE WHEN g.i % 3 = 0 THEN 150000 ELSE 0 END, 2, 'Kolodka ×1, Svecha ×1',
      now() - (g.i % 100000) * interval '5 minute', now(),
      CASE WHEN g.i % 3 = 0 THEN now() END
    FROM generate_series(1, ${ORDERS + WHOLESALE}) g(i)
    JOIN "Client" c ON c.number = CASE WHEN g.i <= ${ORDERS}
      THEN 1 + ((g.i * 7) % ${CLIENTS}) - CASE WHEN (1 + ((g.i * 7) % ${CLIENTS})) % 10 = 0 THEN 1 ELSE 0 END
      ELSE 10 * (1 + (g.i % ${CLIENTS / 10})) END`,
    wh.id,
  );
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Order"', 'number'), ${ORDERS + WHOLESALE})`,
  );
  await prisma.$executeRawUnsafe(`
    INSERT INTO "OrderItem" (id, "orderId", position, "productId", "productCode", name, unit, quantity,
      "unitPriceUzs", "listPriceUzs", "priceSource", "priceOriginal", "priceCurrency", "lineTotalUzs")
    SELECT gen_random_uuid(), o.id, k.k, p.id, p.code, p.name, 'dona', 1, 75000, 75000, 'RETAIL', 75000,
      'UZS', 75000
    FROM "Order" o CROSS JOIN (VALUES (0), (1)) k(k)
    JOIN "Product" p ON p.code = 'P' || lpad(((o.number * 2 + k.k) % ${PRODUCTS})::text, 6, '0')`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "OrderPayment" (id, "orderId", method, "methodName", currency, amount, "amountUzs",
      source, status)
    SELECT gen_random_uuid(), id, 'CASH', 'Naqd', 'UZS', 150000, 150000, 'MANUAL',
      (CASE WHEN status = 'DELIVERED' THEN 'ACCEPTED' WHEN status = 'CANCELLED' THEN 'VOIDED'
            ELSE 'PLANNED' END)::"PaymentLineStatus"
    FROM "Order" WHERE segment = 'RETAIL'`);
  void admin;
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
  if (created || process.env.PERF_RESEED || (await prisma.order.count()) < ORDERS + WHOLESALE) {
    await seed();
  }
  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../src/app.js');
  const { closeAllRedis, redis } = await import('../src/lib/redis.js');
  const { closeQueues } = await import('../src/lib/queue.js');
  const { registerListeners } = await import('../src/modules/listeners.js');
  const { processPriceListJob, requestPriceList } =
    await import('../src/modules/sales/pricelists.service.js');
  const { closePdfBrowser } = await import('../src/lib/pdf.js');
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
  const admin = await login('perfadmin');
  const wm = await login('perfwm');
  const get = (path: string, token: string) =>
    supertest(app).get(path).set('Authorization', `Bearer ${token}`);

  const results: Array<Record<string, unknown>> = [];
  const timeGet = async (name: string, path: string, token: string, limit: number) => {
    for (let i = 0; i < 3; i++) await get(path, token);
    const ms: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const t = performance.now();
      const r = await get(path, token);
      ms.push(performance.now() - t);
      if (r.status !== 200) throw new Error(`${name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    const s = stats(ms);
    results.push({ case: name, ...s, limit, ok: s.p95 < limit ? '✓' : '✗' });
  };

  // So'rovlar soni: tranzaksiyalar sanog'i (har Prisma so'rovi alohida commit).
  const commits = async () =>
    (
      await prisma.$queryRaw<[{ n: bigint }]>`
        SELECT xact_commit AS n FROM pg_stat_database WHERE datname = current_database()`
    )[0].n;
  const queriesFor = async (path: string) => {
    await get(path, admin);
    await prisma.$executeRawUnsafe('SELECT pg_stat_clear_snapshot()');
    const a = await commits();
    await get(path, admin);
    await prisma.$executeRawUnsafe('SELECT pg_stat_clear_snapshot()');
    return Number((await commits()) - a);
  };
  await new Promise((r) => setTimeout(r, 600));
  const q10 = await queriesFor('/api/v1/orders?limit=10');
  await new Promise((r) => setTimeout(r, 600));
  const q30 = await queriesFor('/api/v1/orders?limit=30');

  await timeGet("Buyurtmalar ro'yxati (30 qator)", '/api/v1/orders?limit=30', admin, 200);
  await timeGet('Buyurtmalar q=«Mijoz 123»', '/api/v1/orders?limit=30&q=Mijoz%20123', admin, 200);
  results.push({
    case: `N+1: so'rovlar 10 qator → ${q10}, 30 qator → ${q30}`,
    p50: '-',
    p95: '-',
    max: '-',
    limit: 'teng',
    ok: Math.abs(q30 - q10) <= 1 ? '✓' : '✗',
  });
  await timeGet('Tovar qidiruvi q=«kolodka 12»', '/api/v1/products?q=kolodka%2012', admin, 150);
  await timeGet('Tovar qidiruvi q=«d-1660»', '/api/v1/products?q=d-1660', admin, 150);
  await timeGet("Tovar ro'yxati (q yo'q)", '/api/v1/products', admin, 150);
  await timeGet('Optom doskasi (20 000)', '/api/v1/orders/wholesale/board', wm, 300);

  // «Mijozga berildi»: 20 qatorli buyurtma.
  {
    const client = await prisma.client.findFirstOrThrow({
      where: { segment: 'RETAIL', number: { gt: 100 } },
      orderBy: { number: 'asc' },
    });
    const products = await prisma.product.findMany({ take: 20, orderBy: { code: 'asc' } });
    const ms: number[] = [];
    for (let i = 0; i < 13; i++) {
      const o = await supertest(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${admin}`)
        .set('Idempotency-Key', crypto.randomUUID())
        .send({
          clientId: client.id,
          items: products.map((p) => ({ productId: p.id, quantity: '1' })),
        });
      if (o.status !== 201) throw new Error(`order: ${o.status} ${JSON.stringify(o.body)}`);
      const body = o.body as { id: string; version: number };
      const t = performance.now();
      const d = await supertest(app)
        .post(`/api/v1/orders/${body.id}/deliver`)
        .set('Authorization', `Bearer ${admin}`)
        .send({ version: body.version });
      ms.push(performance.now() - t);
      if (d.status !== 200) throw new Error(`deliver: ${d.status} ${JSON.stringify(d.body)}`);
    }
    const s = stats(ms.slice(3));
    results.push({
      case: '«Mijozga berildi» (20 qator)',
      ...s,
      limit: 300,
      ok: s.p95 < 300 ? '✓' : '✗',
    });
  }

  // Prays: 10 000 tovar (bitta brend).
  {
    const adminUser = await prisma.user.findFirstOrThrow({ where: { login: 'perfadmin' } });
    const { ROLE_PERMISSIONS } = await import('@azauto/shared');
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
    const brand = await prisma.brand.findFirstOrThrow({ where: { name: 'BRAND0' } });
    const client = await prisma.client.findFirstOrThrow({ where: { segment: 'RETAIL' } });
    for (const [format, limitMs] of [
      ['XLSX', 10_000],
      ['PDF', 30_000],
    ] as const) {
      if (format === 'PDF' && !CHROMIUM) {
        results.push({
          case: 'Prays PDF',
          p50: '-',
          p95: "Chromium yo'q",
          max: '-',
          limit: '-',
          ok: '?',
        });
        continue;
      }
      const { id } = await requestPriceList(actor, client.id, {
        format,
        brandIds: [brand.id],
        qualities: [],
        q: '',
        inStockOnly: false,
        showStock: false,
        showFits: true,
      });
      global.gc?.();
      const rss0 = process.memoryUsage().rss;
      let peak = rss0;
      const timer = setInterval(() => {
        peak = Math.max(peak, process.memoryUsage().rss);
      }, 50);
      const t = performance.now();
      await processPriceListJob(id);
      const ms = performance.now() - t;
      clearInterval(timer);
      const row = await prisma.priceListFile.findUniqueOrThrow({ where: { id } });
      const extra = Math.round((peak - rss0) / 1024 / 1024);
      results.push({
        case: `Prays ${format}: ${row.itemCount} tovar (RSS +${extra} MB)`,
        p50: '-',
        p95: `${Math.round(ms)} ms`,
        max: '-',
        limit: `${limitMs} ms, 300 MB`,
        ok: ms < limitMs && extra < 300 && row.status === 'DONE' ? '✓' : '✗',
      });
    }
  }

  console.table(results);
  await closePdfBrowser();
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  if (results.some((r) => r.ok === '✗')) process.exitCode = 1;
}

await main();
