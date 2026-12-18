import type { StockMovementType } from '../../generated/prisma/enums.js';
import { metaOfAny, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { withTx, type Tx } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { D, qtyOut, type Dec, type DecInput } from './money.js';
import { CATALOG_ROOMS, publishSales } from './sales.events.js';

/**
 * Qoldiq servisi (4.5.2.6). Qoldiqni o'zgartiradigan hamma kod `stock.apply` dan o'tadi: u
 * `ProductStock`ni o'zgartiradi, jurnalga yozadi va `Product.stockTotal`/`reservedTotal`ni shu
 * tranzaksiyada qayta hisoblaydi. Boshqa joyda `ProductStock`ga to'g'ridan-to'g'ri yozilmaydi.
 *
 * Qulf tartibi (deadlock bo'lmasligi uchun hamma joyda bir xil): `Product` qatorlari (`id`
 * tartibida, `FOR NO KEY UPDATE`) → `ProductStock` qatorlari (`productId, warehouseId` tartibida).
 * Manfiy qoldiq va `reserved > quantity` bazadagi CHECK bilan ham to'xtatiladi.
 */

export interface StockMovementInput {
  productId: string;
  warehouseId: string;
  type: StockMovementType;
  quantityDelta?: DecInput;
  reservedDelta?: DecInput;
  orderId?: string | null;
  actorId?: string | null;
  note?: string | null;
}

/** Tovar qatorlari qulfi (`id` tartibida). */
export async function lockProducts(tx: Tx, productIds: string[]): Promise<void> {
  const ids = [...new Set(productIds)].sort();
  if (!ids.length) return;
  await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR NO KEY UPDATE`;
}

export interface StockRow {
  productId: string;
  warehouseId: string;
  quantity: Dec;
  reserved: Dec;
}

/**
 * Qoldiq qatorlarini qulflab o'qish (4.8.4, 4-qadam): avval tovarlar, keyin qoldiq qatorlari
 * `productId` tartibida `FOR UPDATE`. Qator bo'lmasa 0 deb hisoblanadi.
 */
export async function lockStocks(
  tx: Tx,
  productIds: string[],
  warehouseId: string | null,
): Promise<StockRow[]> {
  const ids = [...new Set(productIds)].sort();
  if (!ids.length) return [];
  await lockProducts(tx, ids);
  const rows = await tx.$queryRaw<
    Array<{ productId: string; warehouseId: string; quantity: string; reserved: string }>
  >`SELECT "productId", "warehouseId", quantity::text, reserved::text FROM "ProductStock"
    WHERE "productId" = ANY(${ids}::uuid[])
      AND (${warehouseId}::uuid IS NULL OR "warehouseId" = ${warehouseId}::uuid)
    ORDER BY "productId", "warehouseId" FOR UPDATE`;
  return rows.map((r) => ({ ...r, quantity: D(r.quantity), reserved: D(r.reserved) }));
}

/** `stock.apply(tx, movements[])` (4.5.2.6). */
export async function applyStock(tx: Tx, movements: StockMovementInput[]): Promise<string[]> {
  const list = movements
    .map((m) => ({ ...m, q: D(m.quantityDelta ?? 0), r: D(m.reservedDelta ?? 0) }))
    .filter((m) => !m.q.isZero() || !m.r.isZero())
    .sort((a, b) =>
      a.productId === b.productId
        ? a.warehouseId.localeCompare(b.warehouseId)
        : a.productId.localeCompare(b.productId),
    );
  if (!list.length) return [];
  const productIds = [...new Set(list.map((m) => m.productId))];
  await lockProducts(tx, productIds);
  try {
    for (const m of list) {
      // Avval UPDATE: INSERT … ON CONFLICT da CHECK taklif qilingan (manfiy) qatorga ham qo'llanadi.
      const n = await tx.$executeRaw`
        UPDATE "ProductStock" SET quantity = quantity + ${m.q.toString()}::numeric,
          reserved = reserved + ${m.r.toString()}::numeric, "updatedAt" = now()
        WHERE "productId" = ${m.productId}::uuid AND "warehouseId" = ${m.warehouseId}::uuid`;
      if (n === 0) {
        // Tovar qatori qulflangan: shu tovarga parallel INSERT bo'lmaydi.
        await tx.$executeRaw`
          INSERT INTO "ProductStock" ("productId", "warehouseId", quantity, reserved, "updatedAt")
          VALUES (${m.productId}::uuid, ${m.warehouseId}::uuid, ${m.q.toString()}::numeric,
            ${m.r.toString()}::numeric, now())`;
      }
    }
  } catch (err) {
    // CHECK (quantity >= 0, reserved <= quantity): qulfsiz chaqiruvda poyga yoki xato delta.
    if (String((err as Error).message).includes('ProductStock_quantity_check')) {
      throw new AppError('ORDER_STOCK_CHANGED');
    }
    throw err;
  }
  await tx.stockMovement.createMany({
    data: list.map((m) => ({
      productId: m.productId,
      warehouseId: m.warehouseId,
      type: m.type,
      quantityDelta: m.q,
      reservedDelta: m.r,
      orderId: m.orderId ?? null,
      actorId: m.actorId ?? null,
      note: m.note ?? null,
    })),
  });
  await recalcProductTotals(tx, productIds);
  return productIds;
}

/** `stockTotal`/`reservedTotal` — har doim yig'indi (4.5.2.3), +/- emas. */
export async function recalcProductTotals(tx: Tx, productIds: string[]): Promise<void> {
  const ids = [...new Set(productIds)].sort();
  if (!ids.length) return;
  await tx.$executeRaw`
    UPDATE "Product" p SET
      "stockTotal" = COALESCE(s.q, 0), "reservedTotal" = COALESCE(s.r, 0), "updatedAt" = now()
    FROM (SELECT id FROM "Product" WHERE id = ANY(${ids}::uuid[])) t
    LEFT JOIN (
      SELECT "productId", SUM(quantity) AS q, SUM(reserved) AS r FROM "ProductStock"
      WHERE "productId" = ANY(${ids}::uuid[]) GROUP BY "productId"
    ) s ON s."productId" = t.id
    WHERE p.id = t.id`;
}

/**
 * `PUT /products/:id/stock` (4.5.3): absolyut qiymatlar, jurnalda `ADJUSTMENT`. Yangi qiymat
 * bron qilingandan kam bo'lsa → `409 STOCK_BELOW_RESERVED`.
 */
export async function setProductStock(
  productId: string,
  input: { items: Array<{ warehouseId: string; quantity: string }>; note?: string | null },
  actor: ServiceActor,
  opts: { tx?: Tx; type?: StockMovementType } = {},
): Promise<Array<{ warehouseId: string; quantity: string; reserved: string }>> {
  return withTx(opts.tx, async (tx) => {
    const p = await tx.product.findFirst({
      where: { id: productId, deletedAt: null },
      select: { id: true },
    });
    if (!p) throw new AppError('PRODUCT_NOT_FOUND');
    const whIds = [...new Set(input.items.map((i) => i.warehouseId))];
    const whs = await tx.warehouse.findMany({ where: { id: { in: whIds } }, select: { id: true } });
    if (whs.length !== whIds.length) throw new AppError('WAREHOUSE_INVALID');
    const current = await lockStocks(tx, [productId], null);
    const byWh = new Map(current.map((r) => [r.warehouseId, r]));
    const meta = metaOfAny(actor);
    const moves: StockMovementInput[] = [];
    for (const it of input.items) {
      const cur = byWh.get(it.warehouseId);
      const next = D(it.quantity);
      const reserved = cur?.reserved ?? D(0);
      if (next.lessThan(reserved)) {
        throw new AppError('STOCK_BELOW_RESERVED', {
          details: { warehouseId: it.warehouseId, reserved: qtyOut(reserved) },
        });
      }
      moves.push({
        productId,
        warehouseId: it.warehouseId,
        type: opts.type ?? 'ADJUSTMENT',
        quantityDelta: next.minus(cur?.quantity ?? 0),
        actorId: meta.actorId,
        note: input.note ?? null,
      });
    }
    const changed = await applyStock(tx, moves);
    if ((opts.type ?? 'ADJUSTMENT') === 'ADJUSTMENT') {
      await writeAudit(tx, meta, {
        action: 'stock.adjust',
        entityType: 'Product',
        entityId: productId,
        before: {
          items: current.map((r) => ({ warehouseId: r.warehouseId, quantity: qtyOut(r.quantity) })),
        },
        after: { items: input.items, note: input.note ?? null },
      });
    }
    if (changed.length)
      await publishSales(tx, 'stock.changed', { productIds: changed }, CATALOG_ROOMS);
    const rows = await tx.productStock.findMany({
      where: { productId },
      orderBy: { warehouseId: 'asc' },
    });
    return rows.map((r) => ({
      warehouseId: r.warehouseId,
      quantity: qtyOut(r.quantity),
      reserved: qtyOut(r.reserved),
    }));
  });
}
