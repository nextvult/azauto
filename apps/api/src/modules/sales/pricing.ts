import type { Segment } from '@azauto/shared';
import { AppError } from '../../lib/errors.js';
import { prisma, type Tx } from '../../lib/prisma.js';
import { D, money, r0, r2, usdToUzs, uzsToUsd, type Dec } from './money.js';

/**
 * Narx qoidalari (4.6). Narx har doim serverda hisoblanadi (4.6.3).
 * - Dona: `retailSalePrice` (chegirmali) yoki `retailPrice`.
 * - Optom: mijoz narx turi (`ProductPrice`) → `wholesalePriceUsd × kurs` → dona narx.
 */

export interface PricedProduct {
  id: string;
  retailPrice: Dec | null;
  retailSalePrice: Dec | null;
  wholesalePriceUsd: Dec | null;
  prices?: Array<{ priceTypeCode: string; amount: Dec; currency: 'UZS' | 'USD' }>;
}

export interface PriceResult {
  unitPriceUzs: Dec;
  listPriceUzs: Dec;
  discountPercent: number;
  /** RETAIL | RETAIL_SALE | WHOLESALE | PRICE_TYPE:<kod> */
  source: string;
  priceOriginal: Dec;
  priceCurrency: 'UZS' | 'USD';
  /** Optom narx chakanadan farq qilsa (4.6.2). */
  retailPriceUzs: Dec | null;
}

export interface PriceContext {
  segment: Segment;
  /** Mijozning optom narx turi (`ClientWholesaleProfile.priceType`). */
  priceType: string | null;
  rate: Dec;
}

const positive = (x: Dec | null | undefined): x is Dec => !!x && x.greaterThan(0);

/** 4.6.1 `retailPriceFor`. Narx yo'q bo'lsa `null`. */
export function retailPriceFor(p: PricedProduct): PriceResult | null {
  const retail = p.retailPrice ? D(p.retailPrice) : null;
  if (!positive(retail)) return null;
  const sale = p.retailSalePrice ? D(p.retailSalePrice) : null;
  if (positive(sale) && sale.lessThan(retail)) {
    return {
      unitPriceUzs: sale,
      listPriceUzs: retail,
      discountPercent: r0(retail.minus(sale).dividedBy(retail).times(100)).toNumber(),
      source: 'RETAIL_SALE',
      priceOriginal: sale,
      priceCurrency: 'UZS',
      retailPriceUzs: null,
    };
  }
  return {
    unitPriceUzs: retail,
    listPriceUzs: retail,
    discountPercent: 0,
    source: 'RETAIL',
    priceOriginal: retail,
    priceCurrency: 'UZS',
    retailPriceUzs: null,
  };
}

/** 4.6.2 `wholesalePriceFor`. */
export function wholesalePriceFor(
  p: PricedProduct,
  priceType: string | null,
  rate: Dec,
): PriceResult | null {
  const retail = retailPriceFor(p);
  let r: PriceResult | null = null;
  const typed = priceType ? p.prices?.find((x) => x.priceTypeCode === priceType) : undefined;
  if (typed && D(typed.amount).greaterThan(0)) {
    const original = D(typed.amount);
    const unit = typed.currency === 'USD' ? usdToUzs(original, rate) : r2(original);
    r = {
      unitPriceUzs: unit,
      listPriceUzs: unit,
      discountPercent: 0,
      source: `PRICE_TYPE:${typed.priceTypeCode}`,
      priceOriginal: original,
      priceCurrency: typed.currency,
      retailPriceUzs: null,
    };
  } else if (positive(p.wholesalePriceUsd ? D(p.wholesalePriceUsd) : null)) {
    const original = D(p.wholesalePriceUsd);
    const unit = usdToUzs(original, rate);
    r = {
      unitPriceUzs: unit,
      listPriceUzs: unit,
      discountPercent: 0,
      source: 'WHOLESALE',
      priceOriginal: original,
      priceCurrency: 'USD',
      retailPriceUzs: null,
    };
  } else if (retail) {
    return retail;
  }
  if (r && retail && !retail.unitPriceUzs.equals(r.unitPriceUzs)) {
    r.retailPriceUzs = retail.unitPriceUzs;
  }
  return r;
}

export function priceFor(p: PricedProduct, ctx: PriceContext): PriceResult | null {
  return ctx.segment === 'WHOLESALE'
    ? wholesalePriceFor(p, ctx.priceType, ctx.rate)
    : retailPriceFor(p);
}

export function requirePrice(p: PricedProduct, ctx: PriceContext): PriceResult {
  const r = priceFor(p, ctx);
  if (!r) throw new AppError('PRODUCT_NO_PRICE', { details: { productId: p.id } });
  return r;
}

/** API ko'rinishi (4.5.5): `unitPriceUzs`, `listPriceUzs`, `discountPercent`, `priceUsd?`, `source`. */
export function priceView(r: PriceResult | null, rate: Dec) {
  if (!r) return null;
  return {
    unitPriceUzs: money(r.unitPriceUzs),
    listPriceUzs: money(r.listPriceUzs),
    discountPercent: r.discountPercent,
    priceUsd: money(uzsToUsd(r.unitPriceUzs, rate)),
    source: r.source,
    ...(r.retailPriceUzs ? { retailPriceUzs: money(r.retailPriceUzs) } : {}),
  };
}

/** Mijozning optom narx turi (bo'lmasa `null`). */
export async function clientPriceType(
  clientId: string | null | undefined,
  db: Tx | typeof prisma = prisma,
): Promise<string | null> {
  if (!clientId) return null;
  const p = await db.clientWholesaleProfile.findUnique({
    where: { clientId },
    select: { priceType: true },
  });
  return p?.priceType ?? null;
}
