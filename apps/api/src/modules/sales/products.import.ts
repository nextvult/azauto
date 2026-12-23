import { z } from 'zod';
import { type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { prisma, transaction, type Tx } from '../../lib/prisma.js';
import { DataRowError, registerDataEntity, type ImportRowResult } from '../../lib/registries.js';
import { getSetting } from '../settings/settings.service.js';
import { ensureBrand, ensureCategory } from './catalog.service.js';
import { D, money, qtyOut } from './money.js';
import { refreshProductSearch, replaceFitsTx } from './products.service.js';
import { CATALOG_ROOMS, publishSales } from './sales.events.js';
import { applyStock, lockStocks, type StockMovementInput } from './stock.service.js';

/**
 * CSV import/eksport (4.5.4): 7-modul `DataJob` mexanizmi uchun `PRODUCTS` handler'i.
 * Kalit — `code`: bor bo'lsa yangilanadi, yo'q bo'lsa `source = CSV` bilan yaratiladi.
 * Bo'sh katak — o'zgartirilmaydi. `dryRun` — hech narsa yozilmaydi.
 */

/** 7.9.4: mavjud tovar (kod bo'yicha) — `UPDATE` (standart) yoki `SKIP`. */
export const productImportOptions = z
  .object({ onExisting: z.enum(['UPDATE', 'SKIP']).default('UPDATE') })
  .default({ onExisting: 'UPDATE' });
export type ProductImportOptions = z.infer<typeof productImportOptions>;

const MONEY_FIELDS = ['retailPrice', 'retailSalePrice', 'wholesalePriceUsd', 'costPrice'] as const;
const TEXT_FIELDS = { catalogNumber: 50, quality: 100, unit: 20, description: 5000 } as const;

function parseMoney(v: string, field: string): string {
  const s = v.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(s)) throw new DataRowError('IMPORT_ROW_NUMBER_INVALID', field);
  return s;
}
function parseQty(v: string, field: string): string {
  const s = v.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,10}(\.\d{1,3})?$/.test(s)) throw new DataRowError('IMPORT_ROW_NUMBER_INVALID', field);
  return s;
}

export async function importProductRow(
  row: Record<string, string>,
  ctx: { actor: ServiceActor; dryRun: boolean; opts?: Partial<ProductImportOptions> },
): Promise<ImportRowResult> {
  const code = (row.code ?? '').trim();
  if (!code || code.length > 50) throw new DataRowError('IMPORT_ROW_CODE_INVALID', 'code');
  const name = (row.name ?? '').trim();
  if (name.length > 300) throw new DataRowError('IMPORT_ROW_NAME_INVALID', 'name');
  const data: Record<string, unknown> = {};
  for (const f of MONEY_FIELDS) if (row[f]?.trim()) data[f] = parseMoney(row[f], f);
  for (const [f, max] of Object.entries(TEXT_FIELDS)) {
    const v = row[f]?.trim();
    if (!v) continue;
    if (v.length > max) throw new DataRowError('IMPORT_ROW_VALUE_TOO_LONG', f);
    data[f] = v;
  }
  if (name) data.name = name;
  if (row.hidden?.trim()) {
    const h = row.hidden.trim().toLowerCase();
    if (!['1', '0', 'true', 'false'].includes(h))
      throw new DataRowError('IMPORT_ROW_BOOLEAN_INVALID', 'hidden');
    data.isHidden = h === '1' || h === 'true';
  }
  const types = await getSetting('wholesale.priceTypes');
  const prices: Array<{ priceTypeCode: string; amount: string; currency: 'UZS' | 'USD' }> = [];
  const stocks: Array<{ code: string; quantity: string; field: string }> = [];
  for (const [k, v] of Object.entries(row)) {
    if (!v?.trim()) continue;
    if (k.startsWith('price:')) {
      const t = types.find((x) => x.code === k.slice(6).trim());
      if (!t) throw new DataRowError('PRICE_TYPE_UNKNOWN', k);
      prices.push({ priceTypeCode: t.code, amount: parseMoney(v, k), currency: t.currency });
    } else if (k.startsWith('stock:')) {
      stocks.push({ code: k.slice(6).trim(), quantity: parseQty(v, k), field: k });
    }
  }
  const whs = stocks.length
    ? await prisma.warehouse.findMany({
        where: { code: { in: stocks.map((s) => s.code) } },
        select: { id: true, code: true },
      })
    : [];
  for (const s of stocks)
    if (!whs.some((w) => w.code === s.code)) throw new DataRowError('WAREHOUSE_UNKNOWN', s.field);
  const fits = row.fits?.trim()
    ? row.fits
        .split(';')
        .map((f) => f.trim())
        .filter(Boolean)
    : null;
  const existing = await prisma.product.findFirst({
    where: { code, deletedAt: null },
    select: { id: true },
  });
  if (existing && ctx.opts?.onExisting === 'SKIP') return 'SKIPPED';
  if (!existing && !name) throw new DataRowError('IMPORT_ROW_NAME_REQUIRED', 'name');
  if (ctx.dryRun) return existing ? 'UPDATED' : 'CREATED';
  return transaction(async (tx: Tx) => {
    if (row.brand?.trim()) data.brandId = (await ensureBrand(tx, row.brand)).id;
    if (row.category?.trim()) data.categoryId = (await ensureCategory(tx, row.category)).id;
    let id: string;
    if (existing) {
      await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${existing.id}::uuid FOR NO KEY UPDATE`;
      // `ONE_C` tovari CSV bilan yangilansa `source` o'zgarmaydi (4.5.4).
      await tx.product.update({
        where: { id: existing.id },
        data: { ...data, version: { increment: 1 } },
      });
      id = existing.id;
    } else {
      id = (
        await tx.product.create({
          data: { ...(data as { name: string }), code, source: 'CSV' },
          select: { id: true },
        })
      ).id;
    }
    for (const p of prices) {
      await tx.productPrice.upsert({
        where: { productId_priceTypeCode: { productId: id, priceTypeCode: p.priceTypeCode } },
        create: { productId: id, ...p },
        update: { amount: p.amount, currency: p.currency },
      });
    }
    if (fits) await replaceFitsTx(tx, id, fits);
    if (stocks.length) {
      const cur = await lockStocks(tx, [id], null);
      const moves: StockMovementInput[] = [];
      for (const s of stocks) {
        const wh = whs.find((w) => w.code === s.code)!;
        const c = cur.find((r) => r.warehouseId === wh.id);
        const next = D(s.quantity);
        if (c && next.lessThan(c.reserved)) throw new DataRowError('STOCK_BELOW_RESERVED', s.field);
        moves.push({
          productId: id,
          warehouseId: wh.id,
          type: 'IMPORT',
          quantityDelta: next.minus(c?.quantity ?? 0),
          actorId: 'userId' in ctx.actor ? (ctx.actor.userId ?? null) : null,
        });
      }
      await applyStock(tx, moves);
    }
    await refreshProductSearch(tx, [id]);
    await publishSales(tx, 'product.changed', { productIds: [id] }, CATALOG_ROOMS);
    return existing ? 'UPDATED' : 'CREATED';
  }).catch((err: unknown) => {
    if (err instanceof AppError) throw new DataRowError(err.code, 'code');
    throw err;
  });
}

// 7-modul (7.9.4): tannarx ustuni faqat `products.costPrice` ruxsati bor xodimga chiqadi.
async function* exportProductRows(withCost: boolean): AsyncIterable<Record<string, string>[]> {
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.product.findMany({
      where: { deletedAt: null, ...(cursor ? { id: { gt: cursor } } : {}) },
      orderBy: { id: 'asc' },
      take: 1000,
      select: {
        id: true,
        code: true,
        name: true,
        catalogNumber: true,
        quality: true,
        unit: true,
        description: true,
        retailPrice: true,
        retailSalePrice: true,
        wholesalePriceUsd: true,
        costPrice: true,
        isHidden: true,
        brand: { select: { name: true } },
        category: { select: { name: true } },
        fits: { select: { rawName: true }, orderBy: { rawName: 'asc' } },
        prices: { select: { priceTypeCode: true, amount: true } },
        stocks: { select: { quantity: true, warehouse: { select: { code: true } } } },
      },
    });
    if (!rows.length) return;
    yield rows.map((p) => {
      const out: Record<string, string> = {
        code: p.code,
        name: p.name,
        catalogNumber: p.catalogNumber ?? '',
        brand: p.brand?.name ?? '',
        category: p.category?.name ?? '',
        quality: p.quality ?? '',
        unit: p.unit,
        description: p.description ?? '',
        retailPrice: p.retailPrice ? money(p.retailPrice) : '',
        retailSalePrice: p.retailSalePrice ? money(p.retailSalePrice) : '',
        wholesalePriceUsd: p.wholesalePriceUsd ? money(p.wholesalePriceUsd) : '',
        costPrice: withCost && p.costPrice ? money(p.costPrice) : '',
        fits: p.fits.map((f) => f.rawName).join(';'),
        hidden: p.isHidden ? '1' : '0',
      };
      for (const pr of p.prices) out[`price:${pr.priceTypeCode}`] = money(pr.amount);
      for (const s of p.stocks) out[`stock:${s.warehouse.code}`] = qtyOut(s.quantity);
      return out;
    });
    cursor = rows.at(-1)!.id;
    if (rows.length < 1000) return;
  }
}

const col = (key: string, required = false, description = '') => ({
  key,
  aliases: [key],
  required,
  description,
});

export function registerProductImport(): void {
  registerDataEntity({
    entity: 'PRODUCTS',
    importPermission: 'products.manage',
    exportPermission: 'products.manage',
    columns: [
      col('code', true, 'Kalit'),
      col('name', false, 'Yangi tovar uchun majburiy'),
      col('catalogNumber'),
      col('brand', false, "Nomi bo'yicha, yo'q bo'lsa yaratiladi"),
      col('category', false, "Nomi bo'yicha, yo'q bo'lsa yaratiladi"),
      col('quality'),
      col('unit'),
      col('description'),
      col('retailPrice'),
      col('retailSalePrice'),
      col('wholesalePriceUsd'),
      col('costPrice'),
      col('fits', false, "';' bilan, ro'yxat to'liq almashtiriladi"),
      col('hidden', false, '1/0, true/false'),
    ],
    optionsSchema: productImportOptions,
    exportRows: (ctx) =>
      exportProductRows(
        'permissions' in ctx.actor && ctx.actor.permissions.has('products.costPrice'),
      ),
    importRow: (row, ctx) => importProductRow(row, ctx),
  });
}
