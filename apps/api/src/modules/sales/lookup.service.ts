import { normalizeCode, type Segment } from '@azauto/shared';
import { Prisma, prisma } from '../../lib/prisma.js';
import { getCurrentRate } from './fx.service.js';
import { D, money, qtyOut, uzsToUsd } from './money.js';
import { clientPriceType, priceFor } from './pricing.js';
import {
  productSearchKey,
  searchProducts,
  textCondition,
  vehicleTree,
  productFacets,
} from './products.service.js';

/**
 * `productLookup.*` (4.17.8, 8.12): 8-modul katalogi va do'koni uchun o'qish servislari.
 * Yashirin va o'chirilgan tovar hech qayerda qaytmaydi.
 *
 * «Bog'lanmagan» (`searchUnlinked`, `listUnlinked`) tovarlar 8-modul katalog kodlariga
 * (`CatalogCode`) qarab aniqlanadi; u jadval 8-modulda. Shu sabab ular katalog bog'lanishini
 * tekshiradigan funksiyani `setCatalogLinkFilter` orqali oladi; o'rnatilmagan bo'lsa (8-modul
 * hali yo'q) hech bir tovar bog'langan hisoblanmaydi.
 */

type LinkFilter = (alias: string) => Prisma.Sql;
let linkFilter: LinkFilter | null = null;
export function setCatalogLinkFilter(fn: LinkFilter): void {
  linkFilter = fn;
}
const unlinkedSql = (alias: string) =>
  linkFilter ? Prisma.sql`NOT (${linkFilter(alias)})` : Prisma.sql`TRUE`;

const VISIBLE = Prisma.sql`p."deletedAt" IS NULL AND NOT p."isHidden"`;

export interface ProductBrief {
  id: string;
  code: string;
  catalogNumber: string | null;
  catalogNorm: string | null;
  name: string;
  brand: string | null;
  quality: string | null;
  available: string;
  imageUrl: string | null;
}

type BriefRow = {
  id: string;
  code: string;
  catalogNumber: string | null;
  catalogNormalized: string | null;
  name: string;
  brand: string | null;
  quality: string | null;
  available: string;
  imageUrl: string | null;
};

const briefCols = Prisma.sql`p.id, p.code, p."catalogNumber", p."catalogNormalized", p.name, b.name AS brand,
  p.quality, (p."stockTotal" - p."reservedTotal")::text AS available, p."imageUrl"`;

const brief = (r: BriefRow): ProductBrief => ({
  id: r.id,
  code: r.code,
  catalogNumber: r.catalogNumber,
  catalogNorm: r.catalogNormalized,
  name: r.name,
  brand: r.brand,
  quality: r.quality,
  available: qtyOut(r.available),
  imageUrl: r.imageUrl,
});

/** Katalog raqamlari (normallashgan) bo'yicha bitta so'rov (N+1 yo'q). */
export async function findByNorms(norms: string[]): Promise<ProductBrief[]> {
  const keys = [...new Set(norms.map((n) => normalizeCode(n)).filter(Boolean))];
  if (!keys.length) return [];
  const rows = await prisma.$queryRaw<BriefRow[]>`
    SELECT ${briefCols} FROM "Product" p LEFT JOIN "Brand" b ON b.id = p."brandId"
    WHERE ${VISIBLE} AND p."catalogNormalized" = ANY(${keys}::text[])
    ORDER BY p."catalogNormalized", p.name, p.id`;
  return rows.map(brief);
}

/** Matn bo'yicha (4.5.6 qoidasi), kursor bilan. */
export async function search(
  q: string,
  cursor: string | undefined,
  limit: number,
  unlinkedOnly = false,
) {
  const conds = [VISIBLE, textCondition(q)];
  if (unlinkedOnly) conds.push(unlinkedSql('p'));
  if (cursor) conds.push(Prisma.sql`p.id > ${cursor}::uuid`);
  const rows = await prisma.$queryRaw<BriefRow[]>`
    SELECT ${briefCols} FROM "Product" p LEFT JOIN "Brand" b ON b.id = p."brandId"
    WHERE ${Prisma.join(conds, ' AND ')} ORDER BY p.id LIMIT ${limit + 1}`;
  const items = rows.slice(0, limit).map(brief);
  return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
}

/** Katalogga bog'lanmagan, so'rovga to'g'ridan-to'g'ri mos tovarlar (8.9.8). */
export async function searchUnlinked(q: string, limit: number) {
  const nq = normalizeCode(q);
  const conds = [VISIBLE, unlinkedSql('p')];
  conds.push(
    nq.length >= 2
      ? Prisma.sql`(p."catalogNormalized" LIKE ${`${nq}%`} OR ${textCondition(q)})`
      : textCondition(q),
  );
  const rows = await prisma.$queryRaw<BriefRow[]>`
    SELECT ${briefCols} FROM "Product" p LEFT JOIN "Brand" b ON b.id = p."brandId"
    WHERE ${Prisma.join(conds, ' AND ')} ORDER BY p.name, p.id LIMIT ${limit}`;
  return rows.map(brief);
}

/** Katalog raqami ≥ 5 belgili, katalogda uchramaydigan tovarlar (8.9, `PRODUCT` qatorlari). */
export async function listUnlinked(
  q: string | undefined,
  cursor: string | undefined,
  limit: number,
) {
  const conds = [VISIBLE, Prisma.sql`length(p."catalogNormalized") >= 5`, unlinkedSql('p')];
  if (q && q.length >= 2) conds.push(textCondition(q));
  if (cursor) conds.push(Prisma.sql`p.id > ${cursor}::uuid`);
  const rows = await prisma.$queryRaw<BriefRow[]>`
    SELECT ${briefCols} FROM "Product" p LEFT JOIN "Brand" b ON b.id = p."brandId"
    WHERE ${Prisma.join(conds, ' AND ')} ORDER BY p.id LIMIT ${limit + 1}`;
  const items = rows.slice(0, limit).map(brief);
  return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
}

/** Mos mashinalar ro'yxatida hamma so'zlar bor tovarlarning katalog raqamlari (8.9.7, 5-daraja). */
export async function searchByVehicleWords(
  tokens: string[],
  limit: number,
): Promise<Array<{ catalogNorm: string }>> {
  const words = tokens.map((t) => productSearchKey(t)).filter((t) => t.length >= 2);
  if (!words.length) return [];
  const conds = words.map((w) => Prisma.sql`fits.k LIKE ${`%${w}%`}`);
  return prisma.$queryRaw<Array<{ catalogNorm: string }>>`
    SELECT DISTINCT p."catalogNormalized" AS "catalogNorm" FROM "Product" p
    JOIN LATERAL (SELECT string_agg(f."rawName", ' ') AS raw FROM "ProductFit" f WHERE f."productId" = p.id) r ON true
    CROSS JOIN LATERAL (SELECT lower(COALESCE(r.raw, '')) AS k) fits0
    CROSS JOIN LATERAL (SELECT translate(fits0.k, 'c', 'k') AS k) fits
    WHERE ${VISIBLE} AND p."catalogNormalized" IS NOT NULL AND ${Prisma.join(conds, ' AND ')}
    LIMIT ${limit}`;
}

/** Tovarlardagi mashina nomlari (takliflar uchun). */
export async function vehicleNames(q: string, limit: number): Promise<string[]> {
  if (q.trim().length < 2) return [];
  const rows = await prisma.$queryRaw<Array<{ rawName: string }>>`
    SELECT DISTINCT f."rawName" FROM "ProductFit" f JOIN "Product" p ON p.id = f."productId"
    WHERE ${VISIBLE} AND f."rawName" ILIKE ${`%${q.trim().replace(/[%_\\]/g, '\\$&')}%`}
    ORDER BY f."rawName" LIMIT ${limit}`;
  return rows.map((r) => r.rawName);
}

// --- Do'kon (8-modul) ---

export async function shopSearch(input: {
  q?: string;
  brandId?: string;
  quality?: string;
  categoryId?: string;
  fitVehicleModelId?: string;
  inStock?: boolean;
  clientId?: string;
  segment: Segment;
  cursor?: string;
  limit: number;
}) {
  return searchProducts(
    { type: 'SYSTEM' },
    {
      ...(input.q ? { q: input.q } : {}),
      ...(input.brandId ? { brandId: input.brandId } : {}),
      ...(input.quality ? { quality: input.quality } : {}),
      ...(input.categoryId ? { categoryId: input.categoryId } : {}),
      ...(input.fitVehicleModelId ? { fitVehicleModelId: input.fitVehicleModelId } : {}),
      ...(input.inStock ? { inStock: true } : {}),
      ...(input.clientId ? { clientId: input.clientId } : {}),
      ...(input.cursor ? { cursor: input.cursor } : {}),
      limit: input.limit,
    },
  ).then((r) => ({
    ...r,
    // Tannarx do'konga hech qachon chiqmaydi.
    items: r.items.map(({ costPrice: _c, costCurrency: _cc, ...rest }) => rest),
  }));
}

export async function shopGet(productId: string, ctx: { clientId?: string; segment: Segment }) {
  const p = await prisma.product.findFirst({
    where: { id: productId, deletedAt: null, isHidden: false },
    select: {
      id: true,
      code: true,
      catalogNumber: true,
      name: true,
      fullName: true,
      description: true,
      characteristics: true,
      imageUrl: true,
      unit: true,
      quality: true,
      brand: { select: { id: true, name: true } },
      category: { select: { id: true, name: true } },
      stockTotal: true,
      reservedTotal: true,
      fits: { select: { rawName: true, vehicleModelId: true }, orderBy: { rawName: 'asc' } },
    },
  });
  if (!p) return null;
  const [price] = await shopPrice([p.id], ctx);
  const { stockTotal, reservedTotal, ...rest } = p;
  return {
    ...rest,
    available: qtyOut(D(stockTotal).minus(reservedTotal)),
    price: price?.price ?? null,
  };
}

export async function shopFacets(input: { q?: string; categoryId?: string }) {
  const [facets, tree, categories] = await Promise.all([
    productFacets(input),
    vehicleTree(),
    prisma.productCategory.findMany({
      where: { isActive: true },
      orderBy: [{ position: 'asc' }],
      select: { id: true, name: true },
    }),
  ]);
  return { tree, categories, brands: facets.brands, qualities: facets.qualities };
}

/** Narxlar bitta so'rov bilan (4.6). */
export async function shopPrice(
  productIds: string[],
  ctx: { clientId?: string; segment: Segment },
) {
  if (!productIds.length) return [];
  const rate = (await getCurrentRate()).rate;
  const priceType =
    ctx.segment === 'WHOLESALE' && ctx.clientId ? await clientPriceType(ctx.clientId) : null;
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, deletedAt: null, isHidden: false },
    select: {
      id: true,
      retailPrice: true,
      retailSalePrice: true,
      wholesalePriceUsd: true,
      prices: { select: { priceTypeCode: true, amount: true, currency: true } },
    },
  });
  return products.map((p) => {
    const r = priceFor(p, { segment: ctx.segment, priceType, rate });
    return {
      productId: p.id,
      price: r
        ? {
            unitPriceUzs: money(r.unitPriceUzs),
            listPriceUzs: money(r.listPriceUzs),
            discountPercent: r.discountPercent,
            priceUsd: money(uzsToUsd(r.unitPriceUzs, rate)),
            source: r.source,
          }
        : null,
    };
  });
}

export const productLookup = {
  findByNorms,
  search,
  searchUnlinked,
  listUnlinked,
  searchByVehicleWords,
  vehicleNames,
  shopSearch,
  shopGet,
  shopFacets,
  shopPrice,
};
