/**
 * 8-modul tezlik mezonlari (8.17 «Tezlik»):
 *   - katalog qidiruvi: 30 000 zavod qatori + 10 000 kartochka + 50 000 tovar, p95 < 200 ms;
 *   - `GET /shop/products` 50 000 tovarda p95 < 200 ms;
 *   - kuryer `listMyDeliveries` p95 < 50 ms; `GET /couriers/overview` 100 kuryer / 100 000 yetkazish < 200 ms.
 * Oddiy test to'plamiga kirmaydi (uzoq).
 *
 *   pnpm --filter @azauto/api perf:catalog
 *   PERF_RESEED=1 pnpm --filter @azauto/api perf:catalog
 *
 * Alohida baza (`azauto_perf_m8`) va Redis `PERF_REDIS_DB` (standart 10): dev/test bazalariga tegmaydi.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DB = 'azauto_perf_m8';
const DATABASE_URL =
  process.env.PERF_DATABASE_URL ?? `postgresql://postgres:1@localhost:5432/${DB}`;
const PRODUCTS = 50_000;
const FACTORY = 30_000;
const CARDS = 10_000;
const COURIERS = 100;
const DELIVERIES = 100_000;
const RUNS = 30;

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL:
    process.env.PERF_REDIS_URL ?? `redis://localhost:6379/${process.env.PERF_REDIS_DB ?? '10'}`,
  NODE_ENV: 'development',
  LOG_LEVEL: process.env.PERF_LOG_LEVEL ?? 'silent',
  JWT_ACCESS_SECRET: 'perf-access-secret-that-is-long-enough-0123456789',
  JWT_SHOP_SECRET: 'perf-shop-secret-that-is-long-enough-0123456789',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  FILES_DIR: process.env.FILES_DIR ?? '/tmp/azauto-perf-m8-files',
  FILE_URL_SECRET: 'perf-file-url-secret-that-is-long-enough-0123456789',
  VAPID_PUBLIC_KEY:
    'BEXgQ3z1eiNYQalKhSehUxnN5rbFCcNglTN851-hj0XUT9obaribNg4bAHOMmvE6wqUycQKhPuTkTr1OCA9VAP4',
  VAPID_PRIVATE_KEY: 'KfArqM85ozbuD9NT7mEuDBCwgNBc5ew08JXONJLEQ1o',
  VAPID_SUBJECT: 'mailto:perf@example.com',
});

const NAMES = ['Kolodka', 'Disk tormoz', 'Moy filtri', 'Havo filtri', 'Svecha', 'Amortizator'];
const CARS = [
  'Chevrolet Cobalt',
  'Chevrolet Nexia',
  'Chevrolet Malibu',
  'Chevrolet Gentra',
  'Kia K5',
  'BYD Song Plus',
];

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
  const { ensureDefaultWarehouse } = await import('../src/modules/sales/catalog.service.js');
  const { productCodeKey, productSearchKey } =
    await import('../src/modules/sales/products.service.js');
  const { hashPassword } = await import('../src/lib/password.js');
  const { ensureCodeTypes } = await import('../src/modules/catalog/codeTypes.service.js');
  console.log(
    `Seed: ${PRODUCTS} tovar, ${FACTORY} zavod qatori, ${CARDS} kartochka, ${COURIERS} kuryer, ${DELIVERIES} yetkazish…`,
  );
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(`TRUNCATE "CatalogCode", "CatalogCard", "CatalogFactoryRow", "CatalogOeLink",
    "Delivery", "DeliveryZone", "CourierCashHandover", "ProductStock", "ProductPrice", "ProductFit", "Product",
    "Brand", "Warehouse", "Session", "User" RESTART IDENTITY CASCADE`);
  await ensureCodeTypes();
  const wh = await ensureDefaultWarehouse();
  const hash = await hashPassword('perf-password');
  const admin = await prisma.user.create({
    data: { login: 'perfadmin', name: 'Admin', role: 'ADMIN', passwordHash: hash },
  });
  const brands = [];
  for (let i = 0; i < 5; i++)
    brands.push(await prisma.brand.create({ data: { name: `BRAND${i}` } }));
  for (let b = 0; b < PRODUCTS; b += 5000) {
    const rows = [];
    for (let i = b; i < Math.min(PRODUCTS, b + 5000); i++) {
      const code = `P${String(i).padStart(6, '0')}`;
      const cat = `D${1000 + (i % 9000)}`;
      const brand = brands[i % 5]!;
      const name = `${NAMES[i % NAMES.length]} ${i}`;
      rows.push({
        code,
        catalogNumber: cat,
        name,
        brandId: brand.id,
        retailPrice: String(50_000 + (i % 200) * 1000),
        wholesalePriceUsd: String(4 + (i % 50)),
        quality: i % 3 ? 'OEM' : 'Analog',
        stockTotal: String(i % 7),
        searchText: productSearchKey(code, cat, name, brand.name, CARS[i % CARS.length]),
        codeKey: productCodeKey(code, cat),
        catalogNormalized: cat,
      });
    }
    await prisma.product.createMany({ data: rows });
  }
  await prisma.$executeRawUnsafe(
    `INSERT INTO "ProductStock" ("productId", "warehouseId", quantity, reserved, "updatedAt")
     SELECT id, $1::uuid, "stockTotal", 0, now() FROM "Product"`,
    wh.id,
  );
  // Zavod qatorlari: har birida 1–2 FMSI kodi.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "CatalogFactoryRow" (id, "rowHash", "vehicleOriginal", "vehicleLatin", "positionCode", "searchText", "updatedAt")
    SELECT gen_random_uuid(), md5(g::text), c, c, (ARRAY['FRONT','REAR'])[1 + g % 2],
      lower(c) || ' d' || (1000 + g % 9000) || ' ' || (1000 + g % 9000), now()
    FROM generate_series(1, ${FACTORY}) g, LATERAL (SELECT (ARRAY[${CARS.map((c) => `'${c}'`).join(',')}])[1 + g % ${CARS.length}] || ' ' || (g % 300) AS c) v`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "CatalogCode" (id, "factoryRowId", kind, "typeKey", value, norm, digits, position)
    SELECT gen_random_uuid(), r.id, 'STANDARD', 'FMSI', 'D' || n, 'D' || n, n::text, 0
    FROM (SELECT id, 1000 + (row_number() OVER (ORDER BY id)) % 9000 AS n FROM "CatalogFactoryRow") r`);
  await prisma.$executeRawUnsafe(
    `
    INSERT INTO "CatalogCard" (id, vehicles, "searchText", "createdById", "updatedAt")
    SELECT gen_random_uuid(), ARRAY['Card car ' || g], 'card car ' || g || ' d' || (2000 + g % 8000), $1::uuid, now()
    FROM generate_series(1, ${CARDS}) g`,
    admin.id,
  );
  await prisma.$executeRawUnsafe(`
    INSERT INTO "CatalogCode" (id, "cardId", kind, "typeKey", value, norm, digits, position)
    SELECT gen_random_uuid(), c.id, 'STANDARD', 'FMSI', 'D' || n, 'D' || n, n::text, 0
    FROM (SELECT id, 2000 + (row_number() OVER (ORDER BY id)) % 8000 AS n FROM "CatalogCard") c`);
  await prisma.$executeRawUnsafe(
    `
    INSERT INTO "CatalogOeLink" (id, "oeValue", "oeNorm", "targetKind", "targetTypeKey", "targetValue", "targetNorm", "createdById")
    SELECT gen_random_uuid(), '58101-' || g, '58101' || g, 'STANDARD', 'FMSI', 'D' || (1000 + g), 'D' || (1000 + g), $1::uuid
    FROM generate_series(1, 2000) g`,
    admin.id,
  );
  // Kuryerlar va yetkazishlar.
  const zone = await prisma.deliveryZone.create({
    data: { name: 'Shahar', priceUzs: '20000', position: 0 },
  });
  await prisma.$executeRawUnsafe(
    `
    INSERT INTO "User" (id, login, "passwordHash", name, role, "updatedAt")
    SELECT gen_random_uuid(), 'kuryer' || g, $1, 'Kuryer ' || g, 'COURIER', now() FROM generate_series(1, ${COURIERS}) g`,
    hash,
  );
  await prisma.$executeRawUnsafe(
    `
    INSERT INTO "Delivery" (id, code, "orderId", "orderLabel", "clientId", segment, status, "courierId",
      "zoneId", "zoneName", "zonePriceUzs", phone, "addressText", "itemsSnapshot", "cashToCollectUzs",
      "cashCollectedUzs", "feeUzs", "createdById", "createdAt", "closedAt", "closedVia", "closedById")
    SELECT gen_random_uuid(), lpad(to_hex(g), 5, 'A'), gen_random_uuid(), '#' || g, gen_random_uuid(),
      (CASE WHEN g % 3 = 0 THEN 'WHOLESALE' ELSE 'RETAIL' END)::"Segment",
      (CASE WHEN g % 50 = 0 THEN 'ON_ROUTE' ELSE 'DELIVERED' END)::"DeliveryStatus",
      u.id, $1::uuid, 'Shahar', 20000, '+998901234567', 'M', '[]', 50000,
      CASE WHEN g % 50 = 0 THEN NULL ELSE 50000 END, CASE WHEN g % 50 = 0 THEN NULL ELSE 20000 END,
      $2::uuid, now() - (g || ' minutes')::interval,
      CASE WHEN g % 50 = 0 THEN NULL ELSE now() - (g || ' minutes')::interval END,
      CASE WHEN g % 50 = 0 THEN NULL ELSE 'CRM'::"CloseVia" END,
      CASE WHEN g % 50 = 0 THEN NULL ELSE $2::uuid END
    FROM generate_series(1, ${DELIVERIES}) g
    JOIN LATERAL (SELECT id FROM "User" WHERE role = 'COURIER' ORDER BY login OFFSET (g % ${COURIERS}) LIMIT 1) u ON true`,
    zone.id,
    admin.id,
  );
  await prisma.$executeRawUnsafe('ANALYZE');
  console.log(`Seed tayyor: ${Math.round((Date.now() - t0) / 1000)} s`);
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
  if (created || process.env.PERF_RESEED || (await prisma.catalogFactoryRow.count()) < FACTORY)
    await seed();
  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../src/app.js');
  const { closeAllRedis, redis } = await import('../src/lib/redis.js');
  const { closeQueues } = await import('../src/lib/queue.js');
  const { registerListeners } = await import('../src/modules/listeners.js');
  const { updateSettings } = await import('../src/modules/settings/settings.service.js');
  const { botActorFor } = await import('../src/lib/botActor.js');
  const { listMyDeliveries } = await import('../src/modules/delivery/delivery.bot.service.js');
  registerListeners();
  await redis.flushdb();
  await updateSettings([{ key: 'shop.enabled', value: true, scope: 'GLOBAL' }], { actorId: null });
  const app = createApp();
  const r = await supertest(app)
    .post('/api/v1/auth/login')
    .send({ login: 'perfadmin', password: 'perf-password', deviceType: 'WEB' });
  if (r.status !== 200) throw new Error(`login: ${r.status}`);
  const admin = (r.body as { accessToken: string }).accessToken;

  const results: Array<Record<string, unknown>> = [];
  const time = async (
    name: string,
    fn: () => Promise<{ status: number; body?: unknown }>,
    limit: number,
  ) => {
    for (let i = 0; i < 3; i++) await fn();
    const ms: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const t = performance.now();
      const res = await fn();
      ms.push(performance.now() - t);
      if (res.status !== 200) throw new Error(`${name}: ${res.status} ${JSON.stringify(res.body)}`);
    }
    const s = stats(ms);
    results.push({ case: name, ...s, limit, ok: s.p95 < limit ? '✓' : '✗' });
  };
  const get = (p: string, token?: string) => {
    const q = supertest(app).get(p);
    return token ? q.set('Authorization', `Bearer ${token}`) : q;
  };

  for (const q of ['1660', 'd-166', 'D2345', 'cobalt', 'kia k5 12', '58101-15', 'card car 77']) {
    await time(
      `Katalog qidiruvi q=«${q}»`,
      () => get(`/api/v1/catalog/search?q=${encodeURIComponent(q)}`, admin),
      200,
    );
  }
  await time(
    'Katalog qatorlari (FACTORY, 50)',
    () => get('/api/v1/catalog/rows?kind=FACTORY&limit=50', admin),
    200,
  );
  await time(
    "Do'kon: GET /shop/products (q yo'q)",
    () => get('/api/v1/shop/products?limit=40'),
    200,
  );
  await time(
    "Do'kon: GET /shop/products q=«kolodka»",
    () => get('/api/v1/shop/products?q=kolodka&limit=40'),
    200,
  );
  await time(
    'Kuryerlar overview (100 / 100 000)',
    () => get('/api/v1/couriers/overview', admin),
    200,
  );
  const courier = await prisma.user.findFirstOrThrow({
    where: { role: 'COURIER' },
    orderBy: { login: 'asc' },
  });
  const bot = botActorFor({ id: courier.id, role: 'COURIER' });
  await time(
    'Bot: listMyDeliveries (20)',
    async () => {
      await listMyDeliveries(bot, { limit: 20 });
      return { status: 200 };
    },
    50,
  );

  console.table(results);
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  if (results.some((x) => x.ok === '✗')) process.exitCode = 1;
}

await main();
