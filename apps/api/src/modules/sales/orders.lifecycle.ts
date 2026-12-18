import type { RateSource, Segment } from '@azauto/shared';
import { isUserActor, metaOfAny, SYSTEM_ACTOR, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { isUniqueViolation, prisma, transaction, withTx, type Tx } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { recordClientEvent } from '../clients/clients.service.js';
import {
  ensureActiveDealForOrder,
  getActiveDeal,
  getDealById,
  winDealFromOrder,
} from '../deals/deals.service.js';
import { getSetting } from '../settings/settings.service.js';
import { getCurrentRate, validateRate } from './fx.service.js';
import { D, money, qtyOut, r2, sum, type Dec } from './money.js';
import {
  itemsSummaryOf,
  labelOf,
  lockClientAndDeal,
  lockOrder,
  orderPrefix,
  orderResponse,
  recalcClientPurchases,
  schedulePostSaleTask,
  type LockedOrder,
} from './orders.core.js';
import { recalcOrderMoney, validatePayments, type PaymentInput } from './orders.money.js';
import { orderRooms, publishSales } from './sales.events.js';
import { applyStock, lockStocks, type StockMovementInput } from './stock.service.js';

/** Buyurtma hayot sikli: berish, bekor qilish, tashqi tasdiq, tashqi va qo'lda buyurtma (4.8, 4.17). */

type Opts = { tx?: Tx };
const actorIdOf = (a: ServiceActor) => (isUserActor(a) ? a.userId : (a.userId ?? null));

/**
 * 4.8.4 dagi 9–12 va 13-qadamlar (dona berish, optom «To'landi», qo'lda buyurtma): murojaat
 * «Sotildi», xaridlar hisobi, sotuvdan keyingi vazifa, tarix va `order.delivered`.
 */
export async function finishDelivery(
  tx: Tx,
  orderId: string,
  actor: ServiceActor,
  o: { winDeal: boolean; audit: boolean; clientEvent?: Record<string, unknown> },
): Promise<void> {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      number: true,
      clientId: true,
      segment: true,
      kind: true,
      sellerId: true,
      totalUzs: true,
      acceptedUzs: true,
      createdAt: true,
      deliveredAt: true,
      isTest: true,
      dealId: true,
    },
  });
  if (o.winDeal) {
    const deal = await getActiveDeal(order.clientId, { tx });
    if (deal && (deal.status === 'UNSORTED' || deal.status === 'OPEN')) {
      await winDealFromOrder(deal.id, { orderId, amount: money(order.totalUzs) }, actor, { tx });
    }
  }
  await recalcClientPurchases(tx, order.clientId);
  await schedulePostSaleTask(tx, orderId, actor);
  await recordClientEvent(
    {
      clientId: order.clientId,
      dealId: order.dealId,
      actor,
      type: o.clientEvent ? 'order.created' : 'order.delivered',
      data: o.clientEvent ?? { orderId, number: order.number, totalUzs: money(order.totalUzs) },
    },
    { tx },
  );
  if (o.audit) {
    await writeAudit(tx, metaOfAny(actor), {
      action: 'order.deliver',
      entityType: 'Order',
      entityId: orderId,
      after: { totalUzs: money(order.totalUzs), acceptedUzs: money(order.acceptedUzs) },
    });
  }
  await publishSales(
    tx,
    'order.delivered',
    {
      orderId,
      clientId: order.clientId,
      segment: order.segment,
      kind: order.kind,
      sellerId: order.sellerId,
      totalUzs: money(order.totalUzs),
      acceptedUzs: money(order.acceptedUzs),
      createdAt: order.createdAt.toISOString(),
      deliveredAt: (order.deliveredAt ?? new Date()).toISOString(),
      isTest: order.isTest,
    },
    orderRooms(order),
  );
}

// --- Qoldiq tekshiruvi (4.8.4, 4–5-qadamlar) ---

async function checkAndLockStock(
  tx: Tx,
  order: LockedOrder,
  warehouseId: string,
): Promise<Array<{ productId: string; need: Dec }>> {
  const items = await tx.orderItem.findMany({
    where: { orderId: order.id },
    select: { productId: true, quantity: true },
  });
  const needs = new Map<string, Dec>();
  for (const i of items) needs.set(i.productId, (needs.get(i.productId) ?? D(0)).plus(i.quantity));
  const productIds = [...needs.keys()].sort();
  const rows = await lockStocks(tx, productIds, warehouseId);
  const byProduct = new Map(rows.map((r) => [r.productId, r]));
  // `CONFIRMED` buyurtmaning o'z broni (tasdiqlangan ombordagi) bo'sh qoldiqqa qo'shiladi.
  const ownReserve = order.status === 'CONFIRMED' && order.warehouseId === warehouseId;
  const short: Array<{ productId: string; need: string; free: string }> = [];
  for (const productId of productIds) {
    const need = needs.get(productId)!;
    const r = byProduct.get(productId);
    let free = r ? r.quantity.minus(r.reserved) : D(0);
    if (ownReserve) free = free.plus(need);
    if (need.greaterThan(free)) short.push({ productId, need: qtyOut(need), free: qtyOut(free) });
  }
  if (short.length) {
    const all = await tx.productStock.findMany({
      where: { productId: { in: short.map((s) => s.productId) } },
      select: { productId: true, warehouseId: true, quantity: true, reserved: true },
      orderBy: [{ productId: 'asc' }, { warehouseId: 'asc' }],
    });
    throw new AppError('ORDER_STOCK_CHANGED', {
      details: {
        items: short.map((s) => ({
          ...s,
          byWarehouse: all
            .filter((a) => a.productId === s.productId)
            .map((a) => ({
              warehouseId: a.warehouseId,
              free: qtyOut(D(a.quantity).minus(a.reserved)),
            })),
        })),
      },
    });
  }
  return productIds.map((productId) => ({ productId, need: needs.get(productId)! }));
}

async function requireActiveWarehouse(tx: Tx, id: string | null): Promise<string> {
  if (!id) throw new AppError('WAREHOUSE_INVALID');
  const w = await tx.warehouse.findUnique({ where: { id }, select: { isActive: true } });
  if (!w?.isActive) throw new AppError('WAREHOUSE_INVALID');
  return id;
}

// --- «Mijozga berildi» (4.8.4) ---

export async function deliverOrder(
  orderId: string,
  input: {
    version: number;
    warehouseId?: string | null | undefined;
    payments?: PaymentInput[] | undefined;
  },
  actor: ServiceActor,
) {
  await transaction(async (tx) => {
    const order = await lockOrder(tx, orderId, actor, input.version);
    if (order.segment !== 'RETAIL') throw new AppError('ORDER_WRONG_SEGMENT');
    if (order.kind === 'MANUAL' || (order.status !== 'NEW' && order.status !== 'CONFIRMED')) {
      throw new AppError('ORDER_INVALID_STATUS', { details: { status: order.status } });
    }
    const now = new Date();
    const actorId = actorIdOf(actor);
    // 2-qadam: PLANNED qatorlar yangi ro'yxat bilan almashtiriladi.
    if (input.payments) {
      const room = D(order.totalUzs).minus(order.acceptedUzs);
      const { lines, totalUzs: planned } = await validatePayments(input.payments, {
        rate: order.rate,
        maxUzs: room.isNegative() ? D(0) : room,
        requirePositive: false,
      });
      if (planned.plus(order.acceptedUzs).isZero()) throw new AppError('ORDER_PAYMENT_REQUIRED');
      await tx.orderPayment.updateMany({
        where: { orderId, status: 'PLANNED' },
        data: { status: 'VOIDED', voidedAt: now },
      });
      if (lines.length) {
        await tx.orderPayment.createMany({
          data: lines.map((p) => ({
            orderId,
            method: p.method,
            methodName: p.methodName,
            currency: p.currency,
            amount: p.amount,
            amountUzs: p.amountUzs,
            firmCode: p.firmCode,
            source: 'MANUAL' as const,
            status: 'PLANNED' as const,
            createdById: actorId,
          })),
        });
      }
    } else if (D(order.paidUzs).isZero()) {
      throw new AppError('ORDER_PAYMENT_REQUIRED');
    }
    // 3-qadam: ombor.
    const warehouseId = await requireActiveWarehouse(tx, input.warehouseId ?? order.warehouseId);
    // 4–5: qoldiq qatorlari qulfi va tekshiruv.
    const needs = await checkAndLockStock(tx, order, warehouseId);
    // 6: reja qatorlari qabul qilinadi.
    await tx.orderPayment.updateMany({
      where: { orderId, status: 'PLANNED' },
      data: { status: 'ACCEPTED', acceptedAt: now },
    });
    // 7: qoldiq.
    const moves: StockMovementInput[] = [];
    for (const n of needs) {
      if (order.status === 'CONFIRMED' && order.warehouseId) {
        moves.push({
          productId: n.productId,
          warehouseId: order.warehouseId,
          type: 'RELEASE',
          reservedDelta: n.need.negated(),
          orderId,
          actorId,
        });
      }
      moves.push({
        productId: n.productId,
        warehouseId,
        type: 'SALE',
        quantityDelta: n.need.negated(),
        orderId,
        actorId,
      });
    }
    // RELEASE va SALE bir qatorda bo'lsa ketma-ket qo'llanadi (tartib barqaror saralash bilan
    // saqlanadi, CHECK oraliq holatda ham to'g'ri).
    const changed = new Set(await applyStock(tx, moves));
    // 8: holat.
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: 'DELIVERED',
        warehouseId,
        confirmedAt: order.confirmedAt ?? now,
        deliveredAt: now,
        deliveredById: actorId,
        version: { increment: 1 },
      },
    });
    await recalcOrderMoney(tx, orderId);
    await finishDelivery(tx, orderId, actor, { winDeal: true, audit: true });
    if (changed.size) {
      const { CATALOG_ROOMS } = await import('./sales.events.js');
      await publishSales(tx, 'stock.changed', { productIds: [...changed] }, CATALOG_ROOMS);
    }
  });
  return orderResponse(prisma, orderId, actor);
}

/** `orders.confirmExternal` (4.8.4): 1–5-qadamlar, keyin `RESERVE`, `status = CONFIRMED`. */
export async function confirmExternal(orderId: string, actor: ServiceActor, opts: Opts = {}) {
  return withTx(opts.tx, async (tx) => {
    const order = await lockOrder(tx, orderId, actor);
    if (order.status !== 'NEW') {
      throw new AppError('ORDER_INVALID_STATUS', { details: { status: order.status } });
    }
    const warehouseId = await requireActiveWarehouse(tx, order.warehouseId);
    const needs = await checkAndLockStock(tx, order, warehouseId);
    const changed = await applyStock(
      tx,
      needs.map((n) => ({
        productId: n.productId,
        warehouseId,
        type: 'RESERVE' as const,
        reservedDelta: n.need,
        orderId,
        actorId: actorIdOf(actor),
      })),
    );
    await tx.order.update({
      where: { id: orderId },
      data: { status: 'CONFIRMED', confirmedAt: new Date(), version: { increment: 1 } },
    });
    await publishSales(tx, 'order.updated', { orderId, fields: ['status'] }, orderRooms(order));
    if (changed.length) {
      const { CATALOG_ROOMS } = await import('./sales.events.js');
      await publishSales(tx, 'stock.changed', { productIds: changed }, CATALOG_ROOMS);
    }
    return { orderId };
  });
}

// --- Bekor qilish (4.8.5) ---

export async function cancelOrder(
  orderId: string,
  input: { reason: string; version?: number },
  actor: ServiceActor,
  opts: Opts = {},
) {
  const cancelledInvoices: Array<{ id: string; provider: string; providerTxId: string | null }> =
    [];
  await withTx(opts.tx, async (tx) => {
    const order = await lockOrder(tx, orderId, actor, input.version);
    if (order.status !== 'NEW' && order.status !== 'CONFIRMED') {
      throw new AppError('ORDER_INVALID_STATUS', { details: { status: order.status } });
    }
    const now = new Date();
    const actorId = actorIdOf(actor);
    let changed: string[] = [];
    if (order.status === 'CONFIRMED' && order.warehouseId) {
      const items = await tx.orderItem.findMany({
        where: { orderId },
        select: { productId: true, quantity: true },
      });
      await lockStocks(
        tx,
        items.map((i) => i.productId),
        order.warehouseId,
      );
      changed = await applyStock(
        tx,
        items.map((i) => ({
          productId: i.productId,
          warehouseId: order.warehouseId!,
          type: 'RELEASE' as const,
          reservedDelta: D(i.quantity).negated(),
          orderId,
          actorId,
        })),
      );
    }
    await tx.orderPayment.updateMany({
      where: { orderId, status: 'PLANNED' },
      data: { status: 'VOIDED', voidedAt: now },
    });
    // Ochiq online hisoblar (4.10.2): `FOR UPDATE` bilan (Order → Invoice tartibi).
    const open = await tx.$queryRaw<
      Array<{ id: string; provider: string; providerTxId: string | null }>
    >`
      SELECT id, provider, "providerTxId" FROM "Invoice"
      WHERE "orderId" = ${orderId}::uuid AND status IN ('NEW', 'PENDING') ORDER BY id FOR UPDATE`;
    if (open.length) {
      await tx.invoice.updateMany({
        where: { id: { in: open.map((i) => i.id) } },
        data: {
          status: 'CANCELLED',
          cancelReason: 'ORDER_CANCELLED',
          cancelledAt: now,
          version: { increment: 1 },
        },
      });
      cancelledInvoices.push(...open);
    }
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: 'CANCELLED',
        cancelledAt: now,
        cancelledById: actorId,
        cancelReason: input.reason,
        version: { increment: 1 },
      },
    });
    await recalcOrderMoney(tx, orderId);
    await recordClientEvent(
      {
        clientId: order.clientId,
        dealId: order.dealId,
        actor,
        type: 'order.cancelled',
        data: { orderId, number: order.number, reason: input.reason },
      },
      { tx },
    );
    await writeAudit(tx, metaOfAny(actor), {
      action: 'order.cancel',
      entityType: 'Order',
      entityId: orderId,
      before: { status: order.status },
      after: { status: 'CANCELLED', reason: input.reason },
    });
    await publishSales(
      tx,
      'order.cancelled',
      {
        orderId,
        clientId: order.clientId,
        segment: order.segment,
        reason: input.reason,
        isTest: order.isTest,
      },
      orderRooms(order),
    );
    if (changed.length) {
      const { CATALOG_ROOMS } = await import('./sales.events.js');
      await publishSales(tx, 'stock.changed', { productIds: changed }, CATALOG_ROOMS);
    }
    if (cancelledInvoices.length) {
      const { closeAtProviders } = await import('./invoices.service.js');
      closeAtProviders(tx, cancelledInvoices);
    }
  });
  return { orderId };
}

// --- Tashqi buyurtma (4.17.6, 4.17.8) ---

export interface ExternalOrderInput {
  source: 'ONE_C' | 'SHOP';
  externalKey: string;
  externalNumber?: string | null;
  clientId: string;
  segment: Segment;
  items: Array<{
    productId: string;
    qty: string;
    unitPriceUzs: string;
    unitPriceUsd?: string | null;
  }>;
  rate?: string | null;
  isTest: boolean;
  comment?: string | null;
}

/**
 * Tashqi buyurtma qatorlari: narx manfiy bo'lmaydi; bir xil `productId` qatorlari oddiy
 * buyurtmadagidek (4.8.1, 4-tekshiruv) bitta qatorga qo'shiladi (soni yig'iladi). Bir tovar turli
 * narx bilan kelsa birlashtirib bo'lmaydi (qator summasi = son × narx) → `VALIDATION_ERROR`.
 */
function mergeExternalItems(items: ExternalOrderInput['items']) {
  const map = new Map<
    string,
    { productId: string; qty: Dec; unitPriceUzs: Dec; unitPriceUsd: Dec | null }
  >();
  for (const [i, it] of items.entries()) {
    const unitPriceUzs = D(it.unitPriceUzs);
    const unitPriceUsd = it.unitPriceUsd ? D(it.unitPriceUsd) : null;
    if (unitPriceUzs.isNegative() || unitPriceUsd?.isNegative()) {
      throw validationError({ [`items.${i}.unitPriceUzs`]: ['NEGATIVE'] });
    }
    const prev = map.get(it.productId);
    if (!prev) {
      map.set(it.productId, {
        productId: it.productId,
        qty: D(it.qty),
        unitPriceUzs,
        unitPriceUsd,
      });
      continue;
    }
    const samePrice =
      prev.unitPriceUzs.equals(unitPriceUzs) &&
      (prev.unitPriceUsd && unitPriceUsd
        ? prev.unitPriceUsd.equals(unitPriceUsd)
        : prev.unitPriceUsd === unitPriceUsd);
    if (!samePrice) throw validationError({ [`items.${i}.unitPriceUzs`]: ['PRICE_MISMATCH'] });
    prev.qty = prev.qty.plus(it.qty);
  }
  return [...map.values()];
}

/** `orders.createExternal`: `kind = EXTERNAL`, to'lovsiz, `NEW`. `externalKey` bo'yicha idempotent. */
export async function createExternal(
  input: ExternalOrderInput,
  actor: ServiceActor = SYSTEM_ACTOR,
  opts: Opts = {},
): Promise<{ orderId: string; label: string }> {
  const prefix = await orderPrefix();
  const run = () =>
    withTx(opts.tx, async (tx) => {
      await lockClientAndDeal(tx, input.clientId);
      const prior = await tx.order.findUnique({
        where: { externalKey: input.externalKey },
        select: { id: true, number: true },
      });
      if (prior) return { orderId: prior.id, label: labelOf(prefix, prior.number) };
      const client = await tx.client.findFirst({
        where: { id: input.clientId, deletedAt: null },
        select: { id: true, ownerId: true, segment: true },
      });
      if (!client) throw new AppError('CLIENT_NOT_FOUND');
      // 4.8.1, 1-tekshiruv: buyurtma segmenti mijoz segmentiga teng.
      if (client.segment !== input.segment) throw new AppError('ORDER_CLIENT_SEGMENT_MISMATCH');
      const current = input.rate ? null : await getCurrentRate({ tx });
      const rate = input.rate ? validateRate(input.rate) : current!.rate;
      // `Order.rateSource` — `RateSource` qiymati: 1C bergan kurs `ONE_C`; do'kon (`SHOP`) bergan
      // kurs tashqaridan kiritilgan, `fx` jadvalidan emas — `MANUAL`.
      const rateSource: RateSource = current
        ? current.source
        : input.source === 'ONE_C'
          ? 'ONE_C'
          : 'MANUAL';
      const items = mergeExternalItems(input.items);
      const products = await tx.product.findMany({
        where: { id: { in: items.map((i) => i.productId) } },
        select: {
          id: true,
          code: true,
          catalogNumber: true,
          name: true,
          brandId: true,
          brand: { select: { name: true } },
          categoryId: true,
          unit: true,
          isHidden: true,
          deletedAt: true,
        },
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      const lines = items.map((it, i) => {
        const p = byId.get(it.productId);
        // 4.8.1, 5-tekshiruv: o'chirilgan → `PRODUCT_NOT_FOUND`, yashirin → `PRODUCT_HIDDEN`.
        if (!p || p.deletedAt)
          throw new AppError('PRODUCT_NOT_FOUND', { details: { productId: it.productId } });
        if (p.isHidden) throw new AppError('PRODUCT_HIDDEN', { details: { productId: p.id } });
        const qty = it.qty;
        const unit = r2(it.unitPriceUzs);
        return {
          position: i,
          productId: p.id,
          productCode: p.code,
          catalogNumber: p.catalogNumber,
          name: p.name,
          brandId: p.brandId,
          brandName: p.brand?.name ?? null,
          categoryId: p.categoryId,
          unit: p.unit,
          quantity: qty,
          unitPriceUzs: unit,
          listPriceUzs: unit,
          priceSource: 'EXTERNAL',
          priceOriginal: it.unitPriceUsd ?? unit,
          priceCurrency: it.unitPriceUsd ? ('USD' as const) : ('UZS' as const),
          lineTotalUzs: r2(qty.times(unit)),
        };
      });
      const totalUzs = sum(lines.map((l) => l.lineTotalUzs));
      const { dealId } = await ensureActiveDealForOrder(
        client.id,
        { amount: totalUzs.toFixed(2) },
        actor,
        { tx },
      );
      const sellerId = isUserActor(actor) ? actor.userId : client.ownerId;
      const wh = await tx.warehouse.findFirst({
        where:
          input.segment === 'RETAIL' ? { isDefaultRetail: true } : { isDefaultWholesale: true },
        select: { id: true },
      });
      const order = await tx.order.create({
        data: {
          segment: input.segment,
          kind: 'EXTERNAL',
          status: 'NEW',
          clientId: client.id,
          dealId,
          sellerId,
          createdById: actorIdOf(actor),
          warehouseId: wh?.id ?? null,
          rate,
          rateSource,
          totalUzs,
          itemsQuantity: sum(lines.map((l) => l.quantity)),
          itemsSummary: itemsSummaryOf(lines),
          note: input.comment ?? null,
          externalKey: input.externalKey,
          externalNumber: input.externalNumber ?? null,
          externalSource: input.source,
          isTest: input.isTest,
          ...(input.segment === 'WHOLESALE'
            ? { wholesaleStage: 'LIST_RECEIVED' as const, wholesaleStageChangedAt: new Date() }
            : {}),
          items: { createMany: { data: lines } },
        },
        select: { id: true, number: true },
      });
      await recordClientEvent(
        {
          clientId: client.id,
          dealId,
          actor,
          type: 'order.created',
          data: {
            orderId: order.id,
            number: order.number,
            totalUzs: money(totalUzs),
            external: input.source,
          },
        },
        { tx },
      );
      await publishSales(
        tx,
        'order.created',
        {
          orderId: order.id,
          clientId: client.id,
          segment: input.segment,
          kind: 'EXTERNAL',
          sellerId,
          totalUzs: money(totalUzs),
          isTest: input.isTest,
        },
        orderRooms({ segment: input.segment, sellerId }),
      );
      return { orderId: order.id, label: labelOf(prefix, order.number) };
    });
  try {
    return await run();
  } catch (err) {
    if (isUniqueViolation(err) && !opts.tx) {
      const o = await prisma.order.findUnique({
        where: { externalKey: input.externalKey },
        select: { id: true, number: true },
      });
      if (o) return { orderId: o.id, label: labelOf(prefix, o.number) };
    }
    throw err;
  }
}

// --- Qo'lda «Sotildi» → `MANUAL` buyurtma (4.17.1) ---

export async function createManualFromDeal(payload: {
  dealId: string;
  clientId: string;
  amount?: string | null;
  manual: boolean;
  closedAt: string;
}): Promise<{ orderId: string } | null> {
  if (!payload.manual || !payload.amount || !D(payload.amount).greaterThan(0)) return null;
  const externalKey = `deal-won:${payload.dealId}:${new Date(payload.closedAt).toISOString()}`;
  const exists = await prisma.order.findUnique({ where: { externalKey }, select: { id: true } });
  if (exists) return null;
  try {
    return await transaction(async (tx) => {
      const deal = await getDealById(payload.dealId, { tx });
      if (!deal) return null;
      await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${deal.clientId}::uuid FOR NO KEY UPDATE`;
      if (await tx.order.findUnique({ where: { externalKey }, select: { id: true } })) return null;
      const client = await tx.client.findUniqueOrThrow({
        where: { id: deal.clientId },
        select: { ownerId: true },
      });
      const amount = r2(D(payload.amount));
      const rate = await getCurrentRate({ tx });
      const methods = await getSetting('orders.paymentMethods');
      const cash = methods.find((m) => m.code === 'CASH');
      const deliveredAt = deal.closedAt ?? new Date(payload.closedAt);
      const actor = SYSTEM_ACTOR;
      const order = await tx.order.create({
        data: {
          segment: deal.segment,
          kind: 'MANUAL',
          status: 'DELIVERED',
          clientId: deal.clientId,
          dealId: deal.id,
          sellerId: client.ownerId,
          warehouseId: null,
          rate: rate.rate,
          rateSource: rate.source,
          totalUzs: amount,
          paidUzs: amount,
          acceptedUzs: amount,
          externalKey,
          confirmedAt: deliveredAt,
          deliveredAt,
          payments: {
            create: {
              method: 'CASH',
              methodName: cash?.name ?? 'CASH',
              currency: 'UZS',
              amount,
              amountUzs: amount,
              source: 'MANUAL',
              status: 'ACCEPTED',
              acceptedAt: deliveredAt,
            },
          },
        },
        select: { id: true, number: true },
      });
      await finishDelivery(tx, order.id, actor, {
        winDeal: false,
        audit: false,
        clientEvent: {
          orderId: order.id,
          number: order.number,
          totalUzs: money(amount),
          manual: true,
        },
      });
      return { orderId: order.id };
    });
  } catch (err) {
    if (isUniqueViolation(err)) return null;
    throw err;
  }
}
