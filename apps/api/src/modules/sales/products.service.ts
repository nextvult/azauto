import {
  normalizeCode,
  toSearchText,
  type Locale,
  type ProductCreateBody,
  type ProductPatchBody,
  type ProductSearchQuery,
  type Segment,
} from '@azauto/shared';
import { isUserActor, metaOfAny, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import {
  isUniqueViolation,
  Prisma,
  prisma,
  uniqueViolationTarget,
  withTx,
  type Tx,
} from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { writeAudit } from '../audit/audit.service.js';
import { resolveVehicleModel } from '../clients/clients.service.js';
import { getSetting } from '../settings/settings.service.js';
import { ensureBrand, ensureCategory, ensureWarehouse } from './catalog.service.js';
import { getCurrentRate } from './fx.service.js';
import { D, formatUzs, money, moneyOrNull, qtyOut, type Dec } from './money.js';
import { clientPriceType, priceFor, priceView, type PricedProduct } from './pricing.js';
import { CATALOG_ROOMS, publishSales } from './sales.events.js';
import { applyStock, lockProducts, lockStocks, type StockMovementInput } from './stock.service.js';

/** Tovar bazasi (4.5): boshqarish, qidiruv, filtrlar, 1C yozish nuqtalari (4.17.6). */

type Opts = { tx?: Tx };
type Db = Tx | typeof prisma;

// --- Qidiruv indeksi (4.5.6) ---

/**
 * Tovar qidiruv kaliti: 1-modul `toSearchText` (kichik harf, kirill → lotin) va qo'shimcha
 * `c → k`. Shu tufayli «кобальт» («kobalt») va «Cobalt» bir xil kalitga tushadi. Saqlashda ham,
 * so'rovda ham shu funksiya.
 */
export function productSearchKey(...parts: Array<string | null | undefined>): string {
  return toSearchText(...parts).replace(/c/g, 'k');
}

/** Kod kaliti: kod va katalog raqami `normalizeCode` dan o'tib, bo'shliq bilan qo'shiladi. */
export function productCodeKey(code: string, catalogNumber?: string | null): string {
  return [normalizeCode(code), normalizeCode(catalogNumber)].filter(Boolean).join(' ');
}

/** `searchText`, `codeKey`, `catalogNormalized` ni qayta hisoblash (tovar, brend, moslik o'zgarganda). */
export async function refreshProductSearch(tx: Tx, productIds: string[]): Promise<void> {
  if (!productIds.length) return;
  const rows = await tx.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      code: true,
      catalogNumber: true,
      name: true,
      fullName: true,
      quality: true,
      brand: { select: { name: true } },
      fits: { select: { rawName: true } },
    },
  });
  for (const p of rows) {
    await tx.product.update({
      where: { id: p.id },
      data: {
        searchText: productSearchKey(
          p.name,
          p.fullName,
          p.brand?.name,
          p.code,
          p.catalogNumber,
          p.quality,
          ...p.fits.map((f) => f.rawName),
        ),
        codeKey: productCodeKey(p.code, p.catalogNumber),
        catalogNormalized: normalizeCode(p.catalogNumber) || null,
      },
    });
  }
}

// --- Ko'rinish ---

const canSeeCost = (actor: ServiceActor) =>
  !isUserActor(actor) || actor.permissions.has('products.costPrice');

const fullSelect = {
  id: true,
  code: true,
  catalogNumber: true,
  name: true,
  fullName: true,
  brandId: true,
  brand: { select: { id: true, name: true } },
  categoryId: true,
  category: { select: { id: true, name: true } },
  quality: true,
  unit: true,
  manufacturer: true,
  model: true,
  color: true,
  characteristics: true,
  description: true,
  imageUrl: true,
  retailPrice: true,
  retailSalePrice: true,
  wholesalePriceUsd: true,
  costPrice: true,
  costCurrency: true,
  stockTotal: true,
  reservedTotal: true,
  isHidden: true,
  source: true,
  externalId: true,
  catalogNormalized: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  version: true,
  prices: { select: { priceTypeCode: true, amount: true, currency: true } },
  fits: {
    select: { id: true, vehicleModelId: true, rawName: true },
    orderBy: { rawName: 'asc' },
  },
  stocks: {
    select: { warehouseId: true, quantity: true, reserved: true },
    orderBy: { warehouseId: 'asc' },
  },
} satisfies Prisma.ProductSelect;
type FullProduct = Prisma.ProductGetPayload<{ select: typeof fullSelect }>;

/**
 * To'liq kartochka (4.5.5.1). Tannarx (`costPrice`, `costCurrency`) ruxsatsiz javobda umuman
 * bo'lmaydi — serializer darajasida olib tashlanadi (4.3.2).
 */
export function productView(
  p: FullProduct,
  actor: ServiceActor,
  ctx?: { rate: Dec; segment: Segment; priceType: string | null },
) {
  const { costPrice, costCurrency, stockTotal, reservedTotal, prices, stocks, ...rest } = p;
  const priced = asPriced(p);
  return {
    ...rest,
    retailPrice: moneyOrNull(p.retailPrice),
    retailSalePrice: moneyOrNull(p.retailSalePrice),
    wholesalePriceUsd: moneyOrNull(p.wholesalePriceUsd),
    stockTotal: qtyOut(stockTotal),
    reservedTotal: qtyOut(reservedTotal),
    available: qtyOut(D(stockTotal).minus(reservedTotal)),
    prices: prices.map((x) => ({ ...x, amount: money(x.amount) })),
    stocks: stocks.map((s) => ({
      warehouseId: s.warehouseId,
      quantity: qtyOut(s.quantity),
      reserved: qtyOut(s.reserved),
    })),
    ...(ctx ? { price: priceView(priceFor(priced, ctx), ctx.rate) } : {}),
    ...(canSeeCost(actor) ? { costPrice: moneyOrNull(costPrice), costCurrency } : {}),
  };
}

function asPriced(p: {
  id: string;
  retailPrice: Dec | null;
  retailSalePrice: Dec | null;
  wholesalePriceUsd: Dec | null;
  prices?: Array<{ priceTypeCode: string; amount: Dec; currency: 'UZS' | 'USD' }>;
}): PricedProduct {
  return {
    id: p.id,
    retailPrice: p.retailPrice,
    retailSalePrice: p.retailSalePrice,
    wholesalePriceUsd: p.wholesalePriceUsd,
    ...(p.prices ? { prices: p.prices } : {}),
  };
}

export async function getProduct(id: string, actor: ServiceActor, o: { clientId?: string } = {}) {
  const p = await prisma.product.findFirst({ where: { id, deletedAt: null }, select: fullSelect });
  // Yashirin tovar faqat admin tovar boshqaruvida (products.manage) ko'rinadi (4.5.2).
  if (!p || (p.isHidden && isUserActor(actor) && !actor.permissions.has('products.manage'))) {
    throw new AppError('PRODUCT_NOT_FOUND');
  }
  const ctx = await priceContext(actor, o.clientId);
  return productView(p, actor, ctx);
}

// --- Narx konteksti ---

export async function priceContext(
  actor: ServiceActor,
  clientId?: string | null,
  db: Db = prisma,
): Promise<{ rate: Dec; segment: Segment; priceType: string | null }> {
  const rate = (await getCurrentRate()).rate;
  if (clientId) {
    const c = await db.client.findFirst({
      where: { id: clientId, deletedAt: null },
      select: { segment: true },
    });
    // Xodim faqat joriy segmentdagi mijoz narxini oladi (0.4): dona operatori optom mijoz ID'si
    // bilan optom narxlarini ko'rmasin.
    if (!c || (isUserActor(actor) && c.segment !== actor.segment)) {
      throw new AppError('CLIENT_NOT_FOUND');
    }
    return { rate, segment: c.segment, priceType: await clientPriceType(clientId, db) };
  }
  return { rate, segment: isUserActor(actor) ? actor.segment : 'RETAIL', priceType: null };
}

// --- Yaratish va tahrirlash (4.5.3) ---

async function validatePriceTypes(prices: ProductCreateBody['prices']) {
  if (!prices?.length) return [];
  const types = await getSetting('wholesale.priceTypes');
  return prices.map((p, i) => {
    const t = types.find((x) => x.code === p.priceTypeCode);
    if (!t) throw validationError({ [`prices.${i}.priceTypeCode`]: ['PRICE_TYPE_UNKNOWN'] });
    return { priceTypeCode: t.code, amount: p.amount, currency: t.currency };
  });
}

export async function replaceFitsTx(tx: Tx, productId: string, fits: string[]): Promise<void> {
  await tx.productFit.deleteMany({ where: { productId } });
  const names = [...new Set(fits.map((f) => f.trim().replace(/\s+/g, ' ')).filter(Boolean))];
  if (!names.length) return;
  const data = [];
  for (const rawName of names) {
    const vm = await resolveVehicleModel(rawName, { create: true }, { tx });
    data.push({ productId, rawName, vehicleModelId: vm?.vehicleModelId ?? null });
  }
  await tx.productFit.createMany({ data });
}

async function assertCategory(tx: Tx, categoryId: string | null | undefined): Promise<void> {
  if (!categoryId) return;
  const c = await tx.productCategory.findUnique({
    where: { id: categoryId },
    select: { id: true },
  });
  if (!c) throw validationError({ categoryId: ['NOT_FOUND'] });
}

async function assertCodeFree(tx: Tx, code: string, exceptId?: string): Promise<void> {
  const taken = await tx.product.findFirst({
    where: { code, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (taken) throw new AppError('PRODUCT_CODE_TAKEN', { details: { productId: taken.id } });
}

function scalarData(b: Partial<ProductCreateBody>) {
  const out: Prisma.ProductUncheckedUpdateInput = {};
  const keys = [
    'code',
    'catalogNumber',
    'name',
    'fullName',
    'categoryId',
    'quality',
    'unit',
    'manufacturer',
    'model',
    'color',
    'characteristics',
    'description',
    'imageUrl',
    'retailPrice',
    'retailSalePrice',
    'wholesalePriceUsd',
    'costPrice',
    'costCurrency',
    'isHidden',
  ] as const;
  for (const k of keys) {
    if (b[k] !== undefined) (out as Record<string, unknown>)[k] = b[k];
  }
  return out;
}

const auditShape = (p: FullProduct) => ({
  code: p.code,
  name: p.name,
  catalogNumber: p.catalogNumber,
  brandId: p.brandId,
  categoryId: p.categoryId,
  retailPrice: moneyOrNull(p.retailPrice),
  retailSalePrice: moneyOrNull(p.retailSalePrice),
  wholesalePriceUsd: moneyOrNull(p.wholesalePriceUsd),
  costPrice: moneyOrNull(p.costPrice),
  isHidden: p.isHidden,
});

/** `P2002` tovar kodi indeksiga (`Product_code_active_key`) tegishlimi (`err.meta` bo'yicha). */
function isProductCodeTaken(err: Prisma.PrismaClientKnownRequestError): boolean {
  return uniqueViolationTarget(err).includes('Product_code_active_key');
}

/**
 * Tovar yozishdagi noyoblik xatosi: faqat kod indeksi `PRODUCT_CODE_TAKEN`. Boshqa indeks
 * (ma'lumotnoma poygasi: brend, mashina modeli) kod bandligi emas — tashqi tranzaksiya bo'lmasa
 * bir marta qayta urinadi (qayta o'qishda yozuv tayyor bo'ladi), aks holda xato o'zgarmay chiqadi.
 */
async function withProductUnique<T>(canRetry: boolean, run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      if (isProductCodeTaken(err)) throw new AppError('PRODUCT_CODE_TAKEN');
      if (!canRetry || attempt > 0) throw err;
    }
  }
}

export async function createProduct(
  body: ProductCreateBody,
  actor: ServiceActor,
  o: { source?: 'MANUAL' | 'CSV' | 'ONE_C'; externalId?: string | null; tx?: Tx } = {},
) {
  const prices = await validatePriceTypes(body.prices);
  return withProductUnique(!o.tx, () =>
    withTx(o.tx, async (tx) => {
      await assertCodeFree(tx, body.code);
      await assertCategory(tx, body.categoryId);
      const brand = body.brandName ? await ensureBrand(tx, body.brandName) : null;
      const created = await tx.product.create({
        data: {
          ...(scalarData(body) as Prisma.ProductUncheckedCreateInput),
          code: body.code,
          name: body.name,
          brandId: brand?.id ?? null,
          source: o.source ?? 'MANUAL',
          externalId: o.externalId ?? null,
          ...(prices.length ? { prices: { createMany: { data: prices } } } : {}),
        },
        select: { id: true },
      });
      if (body.fits?.length) await replaceFitsTx(tx, created.id, body.fits);
      await refreshProductSearch(tx, [created.id]);
      const p = await tx.product.findUniqueOrThrow({
        where: { id: created.id },
        select: fullSelect,
      });
      await writeAudit(tx, metaOfAny(actor), {
        action: 'product.create',
        entityType: 'Product',
        entityId: p.id,
        after: auditShape(p),
      });
      await publishSales(tx, 'product.changed', { productIds: [p.id] }, CATALOG_ROOMS);
      return productView(p, actor);
    }),
  );
}

/** Tovar qatori qulfi (`FOR NO KEY UPDATE`) — qoldiq servisi bilan bir xil tartib (Product → Stock). */
async function lockProduct(tx: Tx, id: string): Promise<FullProduct> {
  await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${id}::uuid FOR NO KEY UPDATE`;
  const p = await tx.product.findFirst({ where: { id, deletedAt: null }, select: fullSelect });
  if (!p) throw new AppError('PRODUCT_NOT_FOUND');
  return p;
}

export async function updateProduct(
  id: string,
  body: ProductPatchBody,
  actor: ServiceActor,
  o: { tx?: Tx; skipVersion?: boolean } = {},
) {
  const prices = body.prices ? await validatePriceTypes(body.prices) : null;
  return withProductUnique(!o.tx, () =>
    withTx(o.tx, async (tx) => {
      const before = await lockProduct(tx, id);
      if (!o.skipVersion && before.version !== body.version) {
        throw new AppError('CONFLICT', { details: { version: before.version } });
      }
      if (body.code && body.code !== before.code) await assertCodeFree(tx, body.code, id);
      await assertCategory(tx, body.categoryId);
      const data = scalarData(body);
      if (body.brandName !== undefined) {
        data.brandId = body.brandName ? (await ensureBrand(tx, body.brandName)).id : null;
      }
      await tx.product.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
      if (prices) {
        await tx.productPrice.deleteMany({ where: { productId: id } });
        if (prices.length) {
          await tx.productPrice.createMany({ data: prices.map((p) => ({ ...p, productId: id })) });
        }
      }
      if (body.fits) await replaceFitsTx(tx, id, body.fits);
      await refreshProductSearch(tx, [id]);
      const after = await tx.product.findUniqueOrThrow({ where: { id }, select: fullSelect });
      await writeAudit(tx, metaOfAny(actor), {
        action: 'product.update',
        entityType: 'Product',
        entityId: id,
        before: auditShape(before),
        after: auditShape(after),
      });
      await publishSales(tx, 'product.changed', { productIds: [id] }, CATALOG_ROOMS);
      return {
        ...productView(after, actor),
        // 4.5.3: 1C tovari tahrirlansa keyingi sinxron 1C maydonlarini qayta yozadi.
        ...(after.source === 'ONE_C' ? { warning: 'SYNC_OVERWRITES' } : {}),
      };
    }),
  );
}

/** Yumshoq o'chirish (4.5.3). Buyurtmalardagi snapshot o'zgarmaydi. */
export async function deleteProduct(id: string, actor: ServiceActor): Promise<void> {
  await withTx(undefined, async (tx) => {
    const p = await lockProduct(tx, id);
    await tx.product.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit(tx, metaOfAny(actor), {
      action: 'product.delete',
      entityType: 'Product',
      entityId: id,
      before: auditShape(p),
    });
    await publishSales(tx, 'product.changed', { productIds: [id] }, CATALOG_ROOMS);
  });
}

// --- Qidiruv (4.5.5) ---

const VM_CACHE_TTL = 600;

/** Mijoz mashinasi → `VehicleModel` (4.5.2.5). Natija 10 daqiqa Redis'da. */
export async function clientVehicleModelId(vehicleId: string): Promise<string | null> {
  const v = await prisma.clientVehicle.findUnique({
    where: { id: vehicleId },
    select: { model: true, vehicleModelId: true },
  });
  if (!v) return null;
  if (v.vehicleModelId) return v.vehicleModelId;
  const key = `sales:vm:${toSearchText(v.model)}`;
  const cached = await redis.get(key);
  if (cached !== null) return cached || null;
  const r = await resolveVehicleModel(v.model, { create: false });
  await redis.set(key, r?.vehicleModelId ?? '', 'EX', VM_CACHE_TTL);
  return r?.vehicleModelId ?? null;
}

/** Matn sharti (4.5.6): `codeKey LIKE %Q%` yoki har so'z `AND` bilan. */
export function textCondition(q: string): Prisma.Sql {
  const code = normalizeCode(q);
  const words = productSearchKey(q).split(' ').filter(Boolean);
  const wordConds = words.map((w) => {
    const wc = normalizeCode(w);
    return wc
      ? Prisma.sql`(p."searchText" LIKE ${`%${w}%`} OR p."codeKey" LIKE ${`%${wc}%`})`
      : Prisma.sql`p."searchText" LIKE ${`%${w}%`}`;
  });
  const parts: Prisma.Sql[] = [];
  if (code.length >= 2) parts.push(Prisma.sql`p."codeKey" LIKE ${`%${code}%`}`);
  if (wordConds.length) parts.push(Prisma.sql`(${Prisma.join(wordConds, ' AND ')})`);
  if (!parts.length) return Prisma.sql`FALSE`;
  return Prisma.sql`(${Prisma.join(parts, ' OR ')})`;
}

interface SearchCursor {
  f: number;
  s: number;
  n: string;
  i: string;
}
const encodeCursor = (c: SearchCursor) => Buffer.from(JSON.stringify(c)).toString('base64url');
function decodeCursor(raw: string | undefined): SearchCursor | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString()) as SearchCursor;
    if (typeof c.n !== 'string' || typeof c.i !== 'string') throw new Error('x');
    return c;
  } catch {
    throw validationError({ cursor: ['INVALID'] });
  }
}

interface SearchRow {
  id: string;
  code: string;
  catalogNumber: string | null;
  name: string;
  brandId: string | null;
  brandName: string | null;
  quality: string | null;
  unit: string;
  imageUrl: string | null;
  retailPrice: Dec | null;
  retailSalePrice: Dec | null;
  wholesalePriceUsd: Dec | null;
  costPrice: Dec | null;
  costCurrency: 'UZS' | 'USD';
  available: Dec;
  fr: number;
  sr: number;
}

/** `GET /api/v1/products` (4.5.5). */
export async function searchProducts(actor: ServiceActor, q: ProductSearchQuery) {
  if (q.q && q.q.length < 2) throw validationError({ q: ['MIN_2'] });
  const conds: Prisma.Sql[] = [Prisma.sql`p."deletedAt" IS NULL`, Prisma.sql`NOT p."isHidden"`];
  if (q.q) conds.push(textCondition(q.q));
  else if (q.fitVehicleModelId) {
    conds.push(Prisma.sql`EXISTS (SELECT 1 FROM "ProductFit" f WHERE f."productId" = p.id
      AND f."vehicleModelId" = ${q.fitVehicleModelId}::uuid)`);
  }
  if (q.brandId) conds.push(Prisma.sql`p."brandId" = ${q.brandId}::uuid`);
  if (q.quality) conds.push(Prisma.sql`p.quality = ${q.quality}`);
  if (q.categoryId) conds.push(Prisma.sql`p."categoryId" = ${q.categoryId}::uuid`);
  if (q.inStock) conds.push(Prisma.sql`p."stockTotal" - p."reservedTotal" > 0`);
  const vmId = q.clientVehicleId ? await clientVehicleModelId(q.clientVehicleId) : null;
  const fitsExpr = vmId
    ? Prisma.sql`CASE WHEN EXISTS (SELECT 1 FROM "ProductFit" f WHERE f."productId" = p.id
        AND f."vehicleModelId" = ${vmId}::uuid) THEN 0 ELSE 1 END`
    : Prisma.sql`1`;
  const stockExpr = Prisma.sql`CASE WHEN p."stockTotal" - p."reservedTotal" > 0 THEN 0 ELSE 1 END`;
  const cur = decodeCursor(q.cursor);
  const where = Prisma.join(conds, ' AND ');
  const rows = await prisma.$queryRaw<SearchRow[]>`
    SELECT * FROM (
      SELECT p.id, p.code, p."catalogNumber", p.name, p."brandId", b.name AS "brandName", p.quality,
        p.unit, p."imageUrl", p."retailPrice", p."retailSalePrice", p."wholesalePriceUsd",
        p."costPrice", p."costCurrency"::text AS "costCurrency",
        p."stockTotal" - p."reservedTotal" AS available,
        ${fitsExpr}::int AS fr, ${stockExpr}::int AS sr
      FROM "Product" p LEFT JOIN "Brand" b ON b.id = p."brandId"
      WHERE ${where}
    ) x
    ${cur ? Prisma.sql`WHERE (x.fr, x.sr, x.name, x.id) > (${cur.f}::int, ${cur.s}::int, ${cur.n}, ${cur.i}::uuid)` : Prisma.empty}
    ORDER BY x.fr, x.sr, x.name, x.id
    LIMIT ${q.limit + 1}`;
  const page = rows.slice(0, q.limit);
  const items = await decorate(actor, page, q.clientId ?? null);
  const last = page.at(-1);
  return {
    items,
    nextCursor:
      rows.length > q.limit && last
        ? encodeCursor({ f: last.fr, s: last.sr, n: last.name, i: last.id })
        : null,
  };
}

/** Sahifa qatorlariga qoldiq, mos mashinalar va narx (har biri bitta so'rov, N+1 yo'q). */
async function decorate(actor: ServiceActor, page: SearchRow[], clientId: string | null) {
  if (!page.length) return [];
  const ids = page.map((r) => r.id);
  const ctx = await priceContext(actor, clientId);
  const [stocks, fits, prices] = await Promise.all([
    prisma.productStock.findMany({
      where: { productId: { in: ids } },
      select: { productId: true, warehouseId: true, quantity: true },
      orderBy: [{ productId: 'asc' }, { warehouseId: 'asc' }],
    }),
    prisma.$queryRaw<Array<{ productId: string; rawName: string; total: number }>>`
      SELECT "productId", "rawName", total::int FROM (
        SELECT "productId", "rawName",
          row_number() OVER (PARTITION BY "productId" ORDER BY "rawName") AS rn,
          count(*) OVER (PARTITION BY "productId") AS total
        FROM "ProductFit" WHERE "productId" = ANY(${ids}::uuid[])
      ) t WHERE rn <= 4 ORDER BY "productId", "rawName"`,
    ctx.segment === 'WHOLESALE' && ctx.priceType
      ? prisma.productPrice.findMany({
          where: { productId: { in: ids }, priceTypeCode: ctx.priceType },
        })
      : Promise.resolve([]),
  ]);
  const seeCost = canSeeCost(actor);
  return page.map((r) => {
    const f = fits.filter((x) => x.productId === r.id);
    const priced: PricedProduct = {
      id: r.id,
      retailPrice: r.retailPrice ? D(r.retailPrice) : null,
      retailSalePrice: r.retailSalePrice ? D(r.retailSalePrice) : null,
      wholesalePriceUsd: r.wholesalePriceUsd ? D(r.wholesalePriceUsd) : null,
      prices: prices
        .filter((p) => p.productId === r.id)
        .map((p) => ({
          priceTypeCode: p.priceTypeCode,
          amount: D(p.amount),
          currency: p.currency,
        })),
    };
    return {
      id: r.id,
      code: r.code,
      catalogNumber: r.catalogNumber,
      name: r.name,
      brand: r.brandId ? { id: r.brandId, name: r.brandName } : null,
      quality: r.quality,
      unit: r.unit,
      imageUrl: r.imageUrl,
      fitsNames: { names: f.map((x) => x.rawName), total: f[0]?.total ?? 0 },
      fits: r.fr === 0,
      stocks: stocks
        .filter((s) => s.productId === r.id)
        .map((s) => ({ warehouseId: s.warehouseId, quantity: qtyOut(s.quantity) })),
      available: qtyOut(r.available),
      price: priceView(priceFor(priced, ctx), ctx.rate),
      ...(seeCost ? { costPrice: moneyOrNull(r.costPrice), costCurrency: r.costCurrency } : {}),
    };
  });
}

/** `GET /products/facets` (4.5.5.2): brendlar va sifatlar soni bilan, bitta `GROUP BY` so'rov. */
export async function productFacets(q: { q?: string; categoryId?: string }) {
  const conds: Prisma.Sql[] = [Prisma.sql`p."deletedAt" IS NULL`, Prisma.sql`NOT p."isHidden"`];
  if (q.q && q.q.length >= 2) conds.push(textCondition(q.q));
  if (q.categoryId) conds.push(Prisma.sql`p."categoryId" = ${q.categoryId}::uuid`);
  const rows = await prisma.$queryRaw<
    Array<{
      brandId: string | null;
      brandName: string | null;
      quality: string | null;
      g: number;
      n: number;
    }>
  >`SELECT p."brandId", b.name AS "brandName", p.quality,
      GROUPING(p.quality)::int AS g, count(*)::int AS n
    FROM "Product" p LEFT JOIN "Brand" b ON b.id = p."brandId"
    WHERE ${Prisma.join(conds, ' AND ')}
    GROUP BY GROUPING SETS ((p."brandId", b.name), (p.quality))`;
  return {
    brands: rows
      .filter((r) => r.g === 1 && r.brandId)
      .map((r) => ({ id: r.brandId!, name: r.brandName, count: r.n }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name))),
    qualities: rows
      .filter((r) => r.g === 0 && r.quality)
      .map((r) => ({ quality: r.quality!, count: r.n }))
      .sort((a, b) => a.quality.localeCompare(b.quality)),
  };
}

export const VEHICLE_TREE_KEY = 'sales:vehicle-tree';

/** `GET /products/vehicle-tree` (4.5.5.3): «Marka → Model», 10 daqiqa Redis keshi. */
export async function vehicleTree() {
  const cached = await redis.get(VEHICLE_TREE_KEY);
  if (cached) return JSON.parse(cached) as unknown;
  const rows = await prisma.$queryRaw<
    Array<{ make: string; id: string; model: string; imageUrl: string | null; n: number }>
  >`SELECT vm.make, vm.id, vm.model, vm."imageUrl", count(DISTINCT p.id)::int AS n
    FROM "ProductFit" f
    JOIN "Product" p ON p.id = f."productId" AND p."deletedAt" IS NULL AND NOT p."isHidden"
    JOIN "VehicleModel" vm ON vm.id = f."vehicleModelId"
    GROUP BY vm.id ORDER BY vm.make, vm.model`;
  const tree: Array<{
    make: string;
    models: Array<{
      vehicleModelId: string;
      model: string;
      imageUrl: string | null;
      productCount: number;
    }>;
  }> = [];
  for (const r of rows) {
    let m = tree.at(-1);
    if (!m || m.make !== r.make) {
      m = { make: r.make, models: [] };
      tree.push(m);
    }
    m.models.push({
      vehicleModelId: r.id,
      model: r.model,
      imageUrl: r.imageUrl,
      productCount: r.n,
    });
  }
  await redis.set(VEHICLE_TREE_KEY, JSON.stringify(tree), 'EX', 600);
  return tree;
}

/** `GET /products/:id/chat-text` (4.5.5.4): mijoz tilidagi matn. */
export async function productChatText(id: string, actor: ServiceActor, clientId?: string) {
  const p = await prisma.product.findFirst({
    where: { id, deletedAt: null, isHidden: false },
    select: {
      id: true,
      name: true,
      retailPrice: true,
      retailSalePrice: true,
      wholesalePriceUsd: true,
      brand: { select: { name: true } },
      prices: { select: { priceTypeCode: true, amount: true, currency: true } },
    },
  });
  if (!p) throw new AppError('PRODUCT_NOT_FOUND');
  let locale: Locale = 'uz';
  if (clientId) {
    const c = await prisma.client.findFirst({
      where: { id: clientId, deletedAt: null },
      select: { locale: true, segment: true },
    });
    if (!c || (isUserActor(actor) && c.segment !== actor.segment)) {
      throw new AppError('CLIENT_NOT_FOUND');
    }
    locale = c.locale;
  }
  const ctx = await priceContext(actor, clientId);
  const price = priceFor({ ...p, prices: p.prices }, ctx);
  const tpl = (await getSetting('products.chatText'))[locale];
  const text = tpl
    .replaceAll('{brand}', p.brand?.name ?? '')
    .replaceAll('{name}', p.name)
    .replaceAll('{price}', price ? formatUzs(price.unitPriceUzs) : '—')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { text };
}

// --- 1C yozish nuqtalari (4.17.6) ---

export interface ExternalProduct {
  externalId: string;
  code: string;
  name: string;
  catalogNumber?: string | null;
  fullName?: string | null;
  brand?: string | null;
  category?: string | null;
  quality?: string | null;
  unit?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  retailPrice?: string | null;
  retailSalePrice?: string | null;
  wholesalePriceUsd?: string | null;
  costPrice?: string | null;
  costCurrency?: 'UZS' | 'USD';
  isHidden?: boolean;
  prices?: Array<{ priceTypeCode: string; amount: string; currency: 'UZS' | 'USD' }>;
  fits?: string[];
  /** Absolyut qoldiq ombor kodi bo'yicha (`SYNC`, bron saqlanadi). */
  stocks?: Array<{ warehouseCode: string; warehouseName?: string; quantity: string }>;
}

export interface ExternalUpsertSkip {
  externalId: string;
  code: string;
  reason: 'PRODUCT_CODE_TAKEN';
  /** Kodni egallagan faol tovar. */
  productId: string;
}

/**
 * `products.upsertFromExternal` (4.17.6): `(ONE_C, externalId)` bo'yicha yaratadi yoki yangilaydi
 * (`source = ONE_C`). Shu kodli, lekin 1C'ga bog'lanmagan tovar (`MANUAL`/`CSV` yoki `externalId`siz)
 * bo'lsa, ikkinchi nusxa yaratilmaydi: u shu 1C yozuviga bog'lanadi (`source = ONE_C`, `externalId`).
 * Kod boshqa faol tovarda band bo'lsa (o'chirilgan 1C tovarini tiklash, 1C'da kod almashgani, boshqa
 * 1C yozuvi) qator o'tkazib yuboriladi va `skipped`da qaytadi — partiya to'xtamaydi. Qoldiq `SYNC`
 * harakati bilan, bron (`reserved`) o'zgarmaydi. Partiya oxirida bitta `product.changed`.
 */
export async function upsertFromExternal(
  batch: ExternalProduct[],
  opts: Opts & { actor?: ServiceActor } = {},
): Promise<{
  created: number;
  updated: number;
  productIds: string[];
  skipped: ExternalUpsertSkip[];
}> {
  const actor = opts.actor ?? { type: 'SYSTEM' as const, ruleKey: 'onec.sync' };
  return withTx(opts.tx, async (tx) => {
    let created = 0;
    let updated = 0;
    const ids: string[] = [];
    const skipped: ExternalUpsertSkip[] = [];
    // Qulf tartibi (stock.service): partiyaga tegishli hamma tovar avval bir marta, `id` tartibida
    // qulflanadi. Ketma-ket (partiya tartibida) qulflash «Mijozga berildi» bilan deadlock berardi.
    const related = batch.length
      ? await tx.product.findMany({
          where: {
            OR: [
              { source: 'ONE_C', externalId: { in: batch.map((b) => b.externalId) } },
              { code: { in: batch.map((b) => b.code) }, deletedAt: null },
            ],
          },
          select: { id: true },
        })
      : [];
    await lockProducts(
      tx,
      related.map((r) => r.id),
    );
    for (const it of batch) {
      const byExternal = await tx.product.findFirst({
        where: { source: 'ONE_C', externalId: it.externalId },
        select: { id: true },
      });
      const byCode = await tx.product.findFirst({
        where: { code: it.code, deletedAt: null },
        select: { id: true, source: true, externalId: true },
      });
      const existing =
        byExternal ??
        (byCode && (byCode.source !== 'ONE_C' || !byCode.externalId) ? { id: byCode.id } : null);
      if (byCode && byCode.id !== existing?.id) {
        skipped.push({
          externalId: it.externalId,
          code: it.code,
          reason: 'PRODUCT_CODE_TAKEN',
          productId: byCode.id,
        });
        continue;
      }
      const brandId = it.brand ? (await ensureBrand(tx, it.brand)).id : null;
      const categoryId = it.category ? (await ensureCategory(tx, it.category)).id : null;
      const data = {
        code: it.code,
        name: it.name,
        catalogNumber: it.catalogNumber ?? null,
        fullName: it.fullName ?? null,
        brandId,
        categoryId,
        quality: it.quality ?? null,
        unit: it.unit ?? 'dona',
        description: it.description ?? null,
        imageUrl: it.imageUrl ?? null,
        retailPrice: it.retailPrice ?? null,
        retailSalePrice: it.retailSalePrice ?? null,
        wholesalePriceUsd: it.wholesalePriceUsd ?? null,
        costPrice: it.costPrice ?? null,
        costCurrency: it.costCurrency ?? 'UZS',
        ...(it.isHidden !== undefined ? { isHidden: it.isHidden } : {}),
      };
      let id: string;
      if (existing) {
        await tx.product.update({
          where: { id: existing.id },
          data: {
            ...data,
            source: 'ONE_C',
            externalId: it.externalId,
            deletedAt: null,
            version: { increment: 1 },
          },
        });
        id = existing.id;
        updated += 1;
      } else {
        id = (
          await tx.product.create({
            data: { ...data, source: 'ONE_C', externalId: it.externalId },
            select: { id: true },
          })
        ).id;
        created += 1;
      }
      if (it.prices) {
        await tx.productPrice.deleteMany({ where: { productId: id } });
        if (it.prices.length) {
          await tx.productPrice.createMany({
            data: it.prices.map((p) => ({ ...p, productId: id })),
          });
        }
      }
      if (it.fits) await replaceFitsTx(tx, id, it.fits);
      if (it.stocks?.length) await syncStocks(tx, id, it.stocks);
      await refreshProductSearch(tx, [id]);
      ids.push(id);
    }
    if (ids.length) {
      await writeAudit(tx, metaOfAny(actor), {
        action: 'product.sync',
        entityType: 'Product',
        after: { created, updated },
      });
      await publishSales(tx, 'product.changed', { productIds: ids }, CATALOG_ROOMS);
    }
    return { created, updated, productIds: ids, skipped };
  });
}

/** 1C qoldig'i: absolyut qiymat, faqat o'zgargan qatorlar jurnalga (`SYNC`); bron saqlanadi. */
async function syncStocks(
  tx: Tx,
  productId: string,
  stocks: NonNullable<ExternalProduct['stocks']>,
): Promise<void> {
  const current = await lockStocks(tx, [productId], null);
  const byWh = new Map(current.map((r) => [r.warehouseId, r]));
  const moves: StockMovementInput[] = [];
  for (const s of stocks) {
    const wh = await ensureWarehouse(s.warehouseCode, s.warehouseName ?? s.warehouseCode, { tx });
    const cur = byWh.get(wh.id);
    // Bron qilingan miqdordan kam bo'la olmaydi (CHECK): bron o'zgarmaydi.
    let next = D(s.quantity);
    if (cur && next.lessThan(cur.reserved)) next = cur.reserved;
    const delta = next.minus(cur?.quantity ?? 0);
    if (!delta.isZero()) {
      moves.push({ productId, warehouseId: wh.id, type: 'SYNC', quantityDelta: delta });
    }
  }
  await applyStock(tx, moves);
}

/** `products.removeMissingExternal` (4.17.6): 1C'da yo'qolgan `ONE_C` tovarlar yumshoq o'chiriladi. */
export async function removeMissingExternal(
  seenExternalIds: string[],
  opts: Opts = {},
): Promise<{ removed: number }> {
  return withTx(opts.tx, async (tx) => {
    const gone = await tx.product.findMany({
      where: {
        source: 'ONE_C',
        deletedAt: null,
        OR: [{ externalId: null }, { externalId: { notIn: seenExternalIds } }],
      },
      select: { id: true },
    });
    if (!gone.length) return { removed: 0 };
    const ids = gone.map((g) => g.id);
    await tx.product.updateMany({
      where: { id: { in: ids } },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await publishSales(tx, 'product.changed', { productIds: ids }, CATALOG_ROOMS);
    return { removed: ids.length };
  });
}
