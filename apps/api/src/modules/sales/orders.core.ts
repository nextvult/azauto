import type { Segment } from '@azauto/shared';
import { isUserActor, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { type Prisma, type prisma, type Tx } from '../../lib/prisma.js';
import { addDays, localDate, zonedTimeToUtc } from '../../lib/time.js';
import { recordClientEvent, setPurchaseStats } from '../clients/clients.service.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { upsertAutoTask } from '../tasks/auto.service.js';
import { D, money, moneyOrNull, qtyOut, rateOut } from './money.js';
import { orderTotals } from './orders.money.js';

/** Buyurtma yadrosi: qulf, ko'rinish, xaridlar hisobi, sotuvdan keyingi vazifa (4.8). */

type Db = Tx | typeof prisma;

export async function orderPrefix(): Promise<string> {
  return getSetting('orders.numberPrefix');
}
export const labelOf = (prefix: string, n: number) => `${prefix}${n}`;

/** «Z1234», «z1234», «1234» → 1234 (4.2.4). Raqam ko'rinishida bo'lmasa `null`. */
export function parseOrderNumber(q: string): number | null {
  const m = /^\s*[A-Za-z]{0,3}\s*(\d{1,9})\s*$/.exec(q);
  return m ? Number(m[1]) : null;
}

export function itemsSummaryOf(items: Array<{ name: string; quantity: Prisma.Decimal }>): string {
  const s = items.map((i) => `${i.name} ×${qtyOut(i.quantity)}`).join(', ');
  return s.length > 300 ? `${s.slice(0, 299)}…` : s;
}

// --- Qulf (S.1.6 tartibi: Client → Deal → Order → qoldiq) ---

export interface LockedOrder {
  id: string;
  number: number;
  segment: Segment;
  kind: 'STANDARD' | 'MANUAL' | 'EXTERNAL';
  status: 'NEW' | 'CONFIRMED' | 'DELIVERED' | 'CANCELLED';
  wholesaleStage: 'LIST_RECEIVED' | 'PICKING' | 'READY' | 'SHIPPED' | 'PAID' | null;
  clientId: string;
  dealId: string | null;
  vehicleId: string | null;
  sellerId: string | null;
  warehouseId: string | null;
  rate: Prisma.Decimal;
  totalUzs: Prisma.Decimal;
  paidUzs: Prisma.Decimal;
  acceptedUzs: Prisma.Decimal;
  isTest: boolean;
  postSaleTaskId: string | null;
  confirmedAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
  version: number;
}

/** Mijoz qatori va faol murojaat qulfi (buyurtma yozishdan oldin). */
export async function lockClientAndDeal(tx: Tx, clientId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Deal" WHERE "clientId" = ${clientId}::uuid
    AND status IN ('UNSORTED', 'OPEN', 'SPAM') ORDER BY id FOR UPDATE`;
}

/**
 * Amal uchun buyurtma qulfi: mijoz → faol murojaat → buyurtma (`FOR UPDATE`). Qulf kutilayotganda
 * mijoz birlashtirilgan bo'lsa (`clientId` o'zgargan), qaytadan urinadi. Xodim uchun buyurtma
 * joriy segmentda bo'lishi shart (0.4), `version` berilsa tekshiriladi (A.5.4).
 */
export async function lockOrder(
  tx: Tx,
  orderId: string,
  actor: ServiceActor,
  version?: number,
): Promise<LockedOrder> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const head = await tx.order.findUnique({ where: { id: orderId }, select: { clientId: true } });
    if (!head) throw new AppError('ORDER_NOT_FOUND');
    await lockClientAndDeal(tx, head.clientId);
    const rows = await tx.$queryRaw<LockedOrder[]>`
      SELECT id, number, segment::text AS segment, kind::text AS kind, status::text AS status,
        "wholesaleStage"::text AS "wholesaleStage", "clientId", "dealId", "vehicleId", "sellerId",
        "warehouseId", rate, "totalUzs", "paidUzs", "acceptedUzs", "isTest", "postSaleTaskId",
        "confirmedAt", "deliveredAt", "createdAt", version
      FROM "Order" WHERE id = ${orderId}::uuid FOR UPDATE`;
    const o = rows[0];
    if (!o) throw new AppError('ORDER_NOT_FOUND');
    if (o.clientId !== head.clientId) continue;
    if (isUserActor(actor) && o.segment !== actor.segment) throw new AppError('ORDER_NOT_FOUND');
    if (version !== undefined && version !== o.version) {
      throw new AppError('CONFLICT', { details: { version: o.version } });
    }
    return {
      ...o,
      rate: D(o.rate),
      totalUzs: D(o.totalUzs),
      paidUzs: D(o.paidUzs),
      acceptedUzs: D(o.acceptedUzs),
    };
  }
  throw new AppError('CONFLICT');
}

// --- Xaridlar (4.16.2) ---

/** `recalcClientPurchases(tx, clientId)`: har safar to'liq yig'indi, `isTest` kirmaydi. */
export async function recalcClientPurchases(tx: Tx, clientId: string): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ n: number; s: string }>>`
    SELECT COUNT(*)::int AS n, COALESCE(SUM("totalUzs"), 0)::text AS s FROM "Order"
    WHERE "clientId" = ${clientId}::uuid AND status = 'DELIVERED' AND "isTest" = false`;
  await setPurchaseStats(clientId, { count: rows[0]!.n, sumUzs: rows[0]!.s }, { tx });
}

// --- Sotuvdan keyingi vazifa (4.8.6) ---

export async function schedulePostSaleTask(
  tx: Tx,
  orderId: string,
  actor: ServiceActor,
): Promise<void> {
  const o = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      id: true,
      clientId: true,
      dealId: true,
      vehicleId: true,
      sellerId: true,
      deliveredAt: true,
      postSaleTaskId: true,
      items: { select: { categoryId: true } },
      client: { select: { ownerId: true, locale: true } },
    },
  });
  if (o.postSaleTaskId || !o.deliveredAt) return;
  const cfg = await getSetting('orders.postSaleReminder');
  if (!cfg.enabled) return;
  const vehicle =
    (o.vehicleId
      ? await tx.clientVehicle.findUnique({
          where: { id: o.vehicleId },
          select: { vehicleTypeCode: true, vehicleModelId: true },
        })
      : null) ??
    (await tx.clientVehicle.findFirst({
      where: { clientId: o.clientId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { vehicleTypeCode: true, vehicleModelId: true },
    }));
  const types = await getSetting('vehicles.types');
  const type = types.find((t) => t.code === vehicle?.vehicleTypeCode) ?? types[0];
  if (!type) return;
  const categoryIds = [
    ...new Set(o.items.map((i) => i.categoryId).filter((c): c is string => !!c)),
  ];
  const exceptions = cfg.categoryDays
    .filter((c) => c.vehicleTypeCode === type.code && categoryIds.includes(c.categoryId))
    .map((c) => c.days);
  const days = exceptions.length ? Math.min(...exceptions) : type.days;
  const tz = await getCompanyTimezone();
  const dueAt = zonedTimeToUtc(addDays(localDate(o.deliveredAt, tz), days), cfg.time, tz);
  const ownerId = o.client.ownerId ?? o.sellerId ?? undefined;
  const r = await upsertAutoTask(
    {
      kind: 'PURCHASE_REMINDER',
      clientId: o.clientId,
      ...(o.dealId ? { dealId: o.dealId } : {}),
      ...(ownerId ? { ownerId } : {}),
      dueAt,
      line: { code: 'task.auto.purchase_reminder' },
      text: cfg.text[o.client.locale],
      actorType: 'SYSTEM',
      dedupeKey: `post-sale:${o.id}`,
      meta: { orderId: o.id, categoryIds, vehicleModelId: vehicle?.vehicleModelId ?? null },
    },
    { tx },
  );
  if (r.task && r.action !== 'SKIPPED') {
    await tx.order.update({ where: { id: o.id }, data: { postSaleTaskId: r.task.id } });
  } else if (r.skipReason === 'NO_OWNER') {
    await recordClientEvent(
      {
        clientId: o.clientId,
        dealId: o.dealId,
        actor,
        type: 'order.post_sale_skipped',
        data: { orderId: o.id, reason: 'NO_OWNER' },
      },
      { tx },
    );
  }
}

// --- Ko'rinish (4.8.7, 4.8.8) ---

export const canSeeCost = (actor: ServiceActor) =>
  !isUserActor(actor) || actor.permissions.has('products.costPrice');

const fullSelect = {
  id: true,
  number: true,
  segment: true,
  kind: true,
  status: true,
  wholesaleStage: true,
  wholesaleStageChangedAt: true,
  clientId: true,
  dealId: true,
  vehicleId: true,
  sellerId: true,
  createdById: true,
  warehouseId: true,
  rate: true,
  rateSource: true,
  totalUzs: true,
  paidUzs: true,
  acceptedUzs: true,
  itemsQuantity: true,
  itemsSummary: true,
  note: true,
  quoteId: true,
  externalNumber: true,
  externalSource: true,
  isTest: true,
  postSaleTaskId: true,
  confirmedAt: true,
  deliveredAt: true,
  deliveredById: true,
  cancelledAt: true,
  cancelledById: true,
  cancelReason: true,
  createdAt: true,
  updatedAt: true,
  version: true,
  client: {
    select: {
      id: true,
      name: true,
      locale: true,
      phones: { orderBy: { position: 'asc' as const }, take: 1, select: { e164: true } },
    },
  },
  vehicle: { select: { id: true, model: true, year: true, vehicleTypeCode: true } },
  seller: { select: { id: true, name: true } },
  warehouse: { select: { id: true, code: true, name: true } },
  items: { orderBy: { position: 'asc' as const } },
  payments: { orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] },
  invoices: {
    orderBy: { createdAt: 'desc' as const },
    select: {
      id: true,
      number: true,
      groupId: true,
      provider: true,
      amountUzs: true,
      status: true,
      paymentUrl: true,
      cancelReason: true,
      createdAt: true,
      paidAt: true,
    },
  },
} satisfies Prisma.OrderSelect;
type FullOrder = Prisma.OrderGetPayload<{ select: typeof fullSelect }>;

export async function loadOrder(db: Db, id: string): Promise<FullOrder | null> {
  return db.order.findUnique({ where: { id }, select: fullSelect });
}

export function paymentView(p: FullOrder['payments'][number]) {
  return {
    id: p.id,
    method: p.method,
    methodName: p.methodName,
    currency: p.currency,
    amount: money(p.amount),
    amountUzs: money(p.amountUzs),
    firmCode: p.firmCode,
    source: p.source,
    status: p.status,
    invoiceId: p.invoiceId,
    createdAt: p.createdAt,
    acceptedAt: p.acceptedAt,
    voidedAt: p.voidedAt,
  };
}

export function orderView(o: FullOrder, actor: ServiceActor, prefix: string) {
  const cost = canSeeCost(actor);
  const perms = isUserActor(actor) ? actor.permissions : null;
  const has = (k: Parameters<NonNullable<typeof perms>['has']>[0]) => !perms || perms.has(k);
  const open = o.status === 'NEW' || o.status === 'CONFIRMED';
  return {
    id: o.id,
    number: o.number,
    label: labelOf(prefix, o.number),
    segment: o.segment,
    kind: o.kind,
    status: o.status,
    wholesaleStage: o.wholesaleStage,
    wholesaleStageChangedAt: o.wholesaleStageChangedAt,
    externalNumber: o.externalNumber,
    externalSource: o.externalSource,
    isTest: o.isTest,
    client: {
      id: o.client.id,
      name: o.client.name,
      phone: o.client.phones[0]?.e164 ?? null,
      locale: o.client.locale,
    },
    dealId: o.dealId,
    vehicle: o.vehicle,
    seller: o.seller,
    warehouse: o.warehouse,
    rate: rateOut(o.rate),
    rateSource: o.rateSource,
    itemsQuantity: qtyOut(o.itemsQuantity),
    itemsSummary: o.itemsSummary,
    note: o.note,
    quoteId: o.quoteId,
    postSaleTaskId: o.postSaleTaskId,
    items: o.items.map((i) => ({
      id: i.id,
      position: i.position,
      productId: i.productId,
      productCode: i.productCode,
      catalogNumber: i.catalogNumber,
      name: i.name,
      brandId: i.brandId,
      brandName: i.brandName,
      categoryId: i.categoryId,
      unit: i.unit,
      quantity: qtyOut(i.quantity),
      unitPriceUzs: money(i.unitPriceUzs),
      listPriceUzs: money(i.listPriceUzs),
      priceSource: i.priceSource,
      priceOriginal: money(i.priceOriginal),
      priceCurrency: i.priceCurrency,
      lineTotalUzs: money(i.lineTotalUzs),
      ...(cost ? { unitCostUzs: moneyOrNull(i.unitCostUzs) } : {}),
    })),
    payments: o.payments.map(paymentView),
    invoices: o.invoices.map((v) => ({ ...v, amountUzs: money(v.amountUzs) })),
    totals: orderTotals(o),
    steps: {
      created: o.createdAt,
      confirmed: o.confirmedAt,
      delivered: o.deliveredAt,
      cancelled: o.cancelledAt,
    },
    cancelReason: o.cancelReason,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    version: o.version,
    can: {
      deliver: has('orders.deliver') && open && o.segment === 'RETAIL' && o.kind !== 'MANUAL',
      cancel: has('orders.deliver') && open,
      createInvoice: has('invoices.create') && o.status !== 'CANCELLED',
      moveStage: has('orders.create') && o.segment === 'WHOLESALE' && o.status !== 'CANCELLED',
    },
  };
}

export async function orderResponse(db: Db, id: string, actor: ServiceActor) {
  const [o, prefix] = await Promise.all([loadOrder(db, id), orderPrefix()]);
  if (!o) throw new AppError('ORDER_NOT_FOUND');
  return orderView(o, actor, prefix);
}
