import type { Segment } from '@azauto/shared';
import { prisma } from '../../lib/prisma.js';
import { getCurrentRate } from './fx.service.js';
import { D, money, qtyOut, uzsToUsd } from './money.js';
import { clientPriceType, priceFor } from './pricing.js';
import { searchProducts, vehicleTree, productFacets } from './products.service.js';

/**
 * `productLookup.shop*` (4.17.8): 8-modul do'koni uchun o'qish servislari.
 * Yashirin va o'chirilgan tovar hech qayerda qaytmaydi.
 */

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
      // 8.3.3: «partiya» — `quality` (4.5 «Sifat / partiya»), «ishlab chiqarilgan joyi» — `manufacturer`.
      quality: true,
      manufacturer: true,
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
  shopSearch,
  shopGet,
  shopFacets,
  shopPrice,
};
