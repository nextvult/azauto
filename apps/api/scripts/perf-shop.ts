/**
 * 8-modul tezlik mezoni (8.10 «Tezlik»): `GET /shop/products` 50 000 tovarda p95 < 200 ms.
 * Oddiy test to'plamiga kirmaydi.
 *
 *   pnpm --filter @azauto/api perf:shop
 *   PERF_RESEED=1 PERF_DATABASE_URL=postgresql://… PERF_REDIS_DB=10 pnpm --filter @azauto/api perf:shop
 *
 * Standart: alohida baza (`azauto_perf_shop`) va Redis 12-baza — dev/test bazalariga tegmaydi.
 */
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const ADMIN_URL = process.env.PERF_ADMIN_URL ?? 'postgresql://postgres:1@localhost:5432/postgres';
const DATABASE_URL =
  process.env.PERF_DATABASE_URL ?? 'postgresql://postgres:1@localhost:5432/azauto_perf_shop';
const DB = new URL(DATABASE_URL).pathname.slice(1);
const PRODUCTS = 50_000;
const RUNS = 40;

Object.assign(process.env, {
  DATABASE_URL,
  REDIS_URL: `redis://localhost:6379/${process.env.PERF_REDIS_DB ?? '12'}`,
  NODE_ENV: 'development',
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

const NAMES = ['Kolodka', 'Disk tormoz', 'Moy filtri', 'Havo filtri', 'Svecha', 'Amortizator'];
const CARS = ['Chevrolet Cobalt', 'Chevrolet Nexia', 'Chevrolet Malibu', 'Chevrolet Gentra'];

async function seed() {
  const { prisma } = await import('../src/lib/prisma.js');
  const { productCodeKey, productSearchKey } =
    await import('../src/modules/sales/products.service.js');
  console.log(`Seed: ${PRODUCTS} tovar…`);
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(
    `TRUNCATE "ProductStock", "ProductPrice", "ProductFit", "Product", "Brand" RESTART IDENTITY CASCADE`,
  );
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
      const car = CARS[i % CARS.length]!;
      rows.push({
        code,
        catalogNumber: cat,
        name,
        brandId: brand.id,
        retailPrice: String(50_000 + (i % 200) * 1000),
        wholesalePriceUsd: String(4 + (i % 50)),
        quality: i % 3 ? 'OEM' : 'Analog',
        isHidden: i % 50 === 0,
        imageUrl: i % 4 ? null : `https://img.example/${code}.jpg`,
        stockTotal: String(i % 7),
        searchText: productSearchKey(code, cat, name, brand.name, car),
        codeKey: productCodeKey(code, cat),
      });
    }
    await prisma.product.createMany({ data: rows });
  }
  await prisma.$executeRawUnsafe(
    `INSERT INTO "ProductFit" (id, "productId", "rawName")
     SELECT gen_random_uuid(), id, (ARRAY['Chevrolet Cobalt','Chevrolet Nexia','Chevrolet Malibu','Chevrolet Gentra'])[1 + (abs(hashtext(id::text)) % 4)]
     FROM "Product"`,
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
  execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL },
    stdio: 'pipe',
  });
  const { prisma } = await import('../src/lib/prisma.js');
  if (created || process.env.PERF_RESEED || (await prisma.product.count()) < PRODUCTS) await seed();
  const supertest = (await import('supertest')).default;
  const { createApp } = await import('../src/app.js');
  const { closeAllRedis, redis } = await import('../src/lib/redis.js');
  const { closeQueues } = await import('../src/lib/queue.js');
  const { updateSettings } = await import('../src/modules/settings/settings.service.js');
  await redis.flushdb();
  await updateSettings([{ key: 'shop.enabled', value: true, scope: 'GLOBAL' }], { actorId: null });
  const app = createApp();

  const results: Array<Record<string, unknown>> = [];
  const timeGet = async (name: string, path: string, limit = 200) => {
    for (let i = 0; i < 3; i++) await supertest(app).get(path);
    const ms: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      // Har so'rov — alohida «qurilma» (IP limiti 300/daq o'lchovga aralashmasin).
      await redis.del('rl:shop-public:::ffff:127.0.0.1', 'rl:shop-public:127.0.0.1');
      const t = performance.now();
      const r = await supertest(app).get(path);
      ms.push(performance.now() - t);
      if (r.status !== 200) throw new Error(`${name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    const s = stats(ms);
    results.push({ case: name, ...s, limit, ok: s.p95 < limit ? '✓' : '✗' });
  };
  await timeGet("Do'kon katalogi (q yo'q, 20)", '/api/v1/shop/products');
  await timeGet("Do'kon katalogi (40)", '/api/v1/shop/products?limit=40');
  await timeGet('Qidiruv q=«kolodka cobalt»', '/api/v1/shop/products?q=kolodka%20cobalt');
  await timeGet('Qidiruv q=«d-1660»', '/api/v1/shop/products?q=d-1660');
  await timeGet('Filtr quality=OEM', '/api/v1/shop/products?quality=OEM');
  await timeGet('Bosh sahifa', '/api/v1/shop/home');
  console.table(results);
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  if (results.some((r) => r.ok === '✗')) process.exitCode = 1;
}

await main();
