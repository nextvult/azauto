import { createHash } from 'node:crypto';
import type { OrderCreateBody, OrderListQuery, Segment } from '@azauto/shared';
import { isUserActor, metaOfAny, type Actor, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { isUniqueViolation, Prisma, prisma, transaction, type Tx } from '../../lib/prisma.js';
import { zonedTimeToUtc, addDays } from '../../lib/time.js';
import { writeAudit } from '../audit/audit.service.js';
import { recordClientEvent } from '../clients/clients.service.js';
import { searchClientIds } from '../clients/clients.list.js';
import { ensureActiveDealForOrder } from '../deals/deals.service.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { defaultWarehouse } from './catalog.service.js';
import { getCurrentRate } from './fx.service.js';
import { D, max0, money, qtyOut, r2, rateOut, sum, uzsToUsd, usdToUzs, type Dec } from './money.js';
import {
  canSeeCost,
  itemsSummaryOf,
  labelOf,
  lockClientAndDeal,
  lockOrder,
  orderPrefix,
  orderResponse,
  parseOrderNumber,
} from './orders.core.js';
import { orderTotals, validatePayments, type PaymentLine } from './orders.money.js';
import { clientPriceType, priceFor, type PriceResult } from './pricing.js';
import { later, orderRooms, publishSales } from './sales.events.js';

/** Buyurtma yaratish, oldindan hisob, ro'yxat, oyna (4.8.1, 4.8.2, 4.8.7, 4.8.8, 4.9.1). */

type Db = Tx | typeof prisma;

// --- Qoralama: tekshiruvlar va hisob (yaratish va preview uchun bitta mantiq) ---

interface DraftLine {
  productId: string;
  productCode: string;
  catalogNumber: string | null;
  name: string;
  brandId: string | null;
  brandName: string | null;
  categoryId: string | null;
  unit: string;
  quantity: Dec;
  price: PriceResult;
  lineTotalUzs: Dec;
  unitCostUzs: Dec | null;
  available: Dec;
}

interface Draft {
  client: { id: string; segment: Segment; ownerId: string | null; name: string };
  vehicleId: string | null;
  warehouseId: string | null;
  lines: DraftLine[];
  totalUzs: Dec;
  itemsQuantity: Dec;
  rate: Dec;
  rateSource: string;
  payments: { lines: PaymentLine[]; totalUzs: Dec } | null;
  errors: Array<{ code: string; details?: Record<string, unknown> }>;
}

/** Bir xil `productId` qatorlari bitta qatorga (4.8.1, 4-tekshiruv). */
export function mergeItems(items: Array<{ productId: string; quantity: string }>) {
  const map = new Map<string, Dec>();
  for (const it of items) map.set(it.productId, (map.get(it.productId) ?? D(0)).plus(it.quantity));
  return [...map.entries()].map(([productId, quantity]) => ({ productId, quantity }));
}

const productSelect = {
  id: true,
  code: true,
  catalogNumber: true,
  name: true,
  brandId: true,
  brand: { select: { name: true } },
  categoryId: true,
  unit: true,
  retailPrice: true,
  retailSalePrice: true,
  wholesalePriceUsd: true,
  costPrice: true,
  costCurrency: true,
  stockTotal: true,
  reservedTotal: true,
  isHidden: true,
  deletedAt: true,
  prices: { select: { priceTypeCode: true, amount: true, currency: true } },
} satisfies Prisma.ProductSelect;

/** Tovar qatorlari narx bilan (4.6). Yashirin → `PRODUCT_HIDDEN`, yo'q → `PRODUCT_NOT_FOUND`. */
export async function priceLines(
  db: Db,
  items: Array<{ productId: string; quantity: Dec }>,
  ctx: { segment: Segment; priceType: string | null; rate: Dec },
): Promise<DraftLine[]> {
  const products = await db.product.findMany({
    where: { id: { in: items.map((i) => i.productId) } },
    select: productSelect,
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  return items.map((it) => {
    const p = byId.get(it.productId);
    if (!p || p.deletedAt)
      throw new AppError('PRODUCT_NOT_FOUND', { details: { productId: it.productId } });
    if (p.isHidden) throw new AppError('PRODUCT_HIDDEN', { details: { productId: p.id } });
    const price = priceFor(p, ctx);
    if (!price) throw new AppError('PRODUCT_NO_PRICE', { details: { productId: p.id } });
    const cost = p.costPrice ? D(p.costPrice) : null;
    return {
      productId: p.id,
      productCode: p.code,
      catalogNumber: p.catalogNumber,
      name: p.name,
      brandId: p.brandId,
      brandName: p.brand?.name ?? null,
      categoryId: p.categoryId,
      unit: p.unit,
      quantity: it.quantity,
      price,
      lineTotalUzs: r2(it.quantity.times(price.unitPriceUzs)),
      unitCostUzs: cost ? (p.costCurrency === 'USD' ? usdToUzs(cost, ctx.rate) : cost) : null,
      available: D(p.stockTotal).minus(p.reservedTotal),
    };
  });
}

async function buildDraft(
  db: Db,
  actor: Actor,
  body: OrderCreateBody,
  mode: 'create' | 'preview',
): Promise<Draft> {
  const errors: Draft['errors'] = [];
  const fail = (e: AppError) => {
    if (mode === 'create') throw e;
    errors.push({ code: e.code, ...(e.details ? { details: e.details } : {}) });
  };
  const segment = actor.segment;
  const client = await db.client.findFirst({
    where: { id: body.clientId, deletedAt: null },
    select: {
      id: true,
      segment: true,
      ownerId: true,
      name: true,
      _count: { select: { phones: true } },
      vehicles: { select: { id: true }, orderBy: { createdAt: 'asc' }, take: 2 },
    },
  });
  if (!client) throw new AppError('CLIENT_NOT_FOUND');
  if (client.segment !== segment) throw new AppError('ORDER_CLIENT_SEGMENT_MISMATCH');
  if (segment === 'RETAIL' && client._count.phones === 0)
    fail(new AppError('ORDER_CLIENT_NO_PHONE'));
  let vehicleId: string | null = null;
  if (body.vehicleId) {
    const v = await db.clientVehicle.findFirst({
      where: { id: body.vehicleId, clientId: client.id },
      select: { id: true },
    });
    if (!v) throw new AppError('ORDER_VEHICLE_INVALID');
    vehicleId = v.id;
  } else if (client.vehicles.length === 1) vehicleId = client.vehicles[0]!.id;

  const rateInfo = await getCurrentRate(db === prisma ? {} : { tx: db });
  const priceType = segment === 'WHOLESALE' ? await clientPriceType(client.id, db) : null;
  const lines = await priceLines(db, mergeItems(body.items), {
    segment,
    priceType,
    rate: rateInfo.rate,
  });
  if (lines.length > 200) throw validationError({ items: ['MAX_200'] });

  // 6-tekshiruv (faqat dona): qulfsiz; aniq tekshiruv «Mijozga berildi»da.
  if (segment === 'RETAIL') {
    const short = lines.filter((l) => l.quantity.greaterThan(l.available));
    if (short.length) {
      fail(
        new AppError('ORDER_STOCK_INSUFFICIENT', {
          details: {
            items: short.map((l) => ({
              productId: l.productId,
              requested: qtyOut(l.quantity),
              available: qtyOut(l.available),
            })),
          },
        }),
      );
    }
  }

  let warehouseId: string | null;
  if (body.warehouseId) {
    const w = await db.warehouse.findUnique({
      where: { id: body.warehouseId },
      select: { isActive: true },
    });
    if (!w?.isActive) throw new AppError('WAREHOUSE_INVALID');
    warehouseId = body.warehouseId;
  } else {
    const w = await defaultWarehouse(db, segment);
    if (!w?.isActive) throw new AppError('WAREHOUSE_INVALID');
    warehouseId = w.id;
  }

  const totalUzs = sum(lines.map((l) => l.lineTotalUzs));
  const itemsQuantity = sum(lines.map((l) => l.quantity));
  let payments: Draft['payments'] = null;
  try {
    if (body.payments) {
      payments = await validatePayments(body.payments, {
        rate: rateInfo.rate,
        maxUzs: totalUzs,
        requirePositive: segment === 'RETAIL',
      });
    } else if (segment === 'RETAIL') {
      // «Hech narsa tegilmasa Naqd to'liq summaga to'laydi» (4.8.1, 8-tekshiruv).
      payments = await validatePayments([{ method: 'CASH', amount: totalUzs.toFixed(2) }], {
        rate: rateInfo.rate,
        maxUzs: totalUzs,
        requirePositive: true,
      });
    } else payments = { lines: [], totalUzs: D(0) };
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    fail(e);
  }
  return {
    client: { id: client.id, segment: client.segment, ownerId: client.ownerId, name: client.name },
    vehicleId,
    warehouseId,
    lines,
    totalUzs,
    itemsQuantity,
    rate: rateInfo.rate,
    rateSource: rateInfo.source,
    payments,
    errors,
  };
}

// --- Oldindan hisob (4.8.2) ---

export async function previewOrder(actor: Actor, body: OrderCreateBody) {
  const d = await buildDraft(prisma, actor, body, 'preview');
  const exceedsErr = d.errors.find((e) => e.code === 'ORDER_PAYMENT_EXCEEDS_TOTAL');
  const exceeds = !!exceedsErr;
  // `EXCEEDS`da to'lov qatorlari rad etilgan (`payments = null`), kiritilgan yig'indi xato
  // tafsilotida (`validatePayments`: `details.paidUzs`).
  const enteredUzs = exceedsErr?.details?.paidUzs;
  const paid = typeof enteredUzs === 'string' ? D(enteredUzs) : (d.payments?.totalUzs ?? D(0));
  const paymentState = exceeds
    ? 'EXCEEDS'
    : paid.isZero()
      ? 'EMPTY'
      : paid.equals(d.totalUzs)
        ? 'FULL'
        : 'PARTIAL';
  const cost = canSeeCost(actor);
  return {
    items: d.lines.map((l) => ({
      productId: l.productId,
      name: l.name,
      brandName: l.brandName,
      quantity: qtyOut(l.quantity),
      unitPriceUzs: money(l.price.unitPriceUzs),
      listPriceUzs: money(l.price.listPriceUzs),
      discountPercent: l.price.discountPercent,
      priceSource: l.price.source,
      lineTotalUzs: money(l.lineTotalUzs),
      available: qtyOut(l.available),
      stockOk: d.client.segment === 'WHOLESALE' || !l.quantity.greaterThan(l.available),
      ...(cost ? { unitCostUzs: l.unitCostUzs ? money(l.unitCostUzs) : null } : {}),
    })),
    rate: rateOut(d.rate),
    totalUzs: money(d.totalUzs),
    totalUsd: money(uzsToUsd(d.totalUzs, d.rate)),
    paidUzs: money(paid),
    ...(actor.segment === 'WHOLESALE'
      ? { debtUzs: money(max0(d.totalUzs.minus(paid))) }
      : { discountUzs: money(max0(d.totalUzs.minus(paid))) }),
    paymentState,
    errors: d.errors,
  };
}

// --- Yaratish (4.8.1, 4.9.1) ---

export function requestHashOf(body: unknown): string {
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

async function existingByKey(db: Db, createdById: string, key: string, hash: string) {
  const o = await db.order.findUnique({
    where: { createdById_idempotencyKey: { createdById, idempotencyKey: key } },
    select: { id: true, requestHash: true },
  });
  if (o && o.requestHash !== hash) throw new AppError('IDEMPOTENCY_MISMATCH');
  return o;
}

/**
 * `POST /orders`. Javob `{ created, order }`: bir xil kalit bilan qayta kelgan so'rov
 * (shu xodimdan) mavjud buyurtmani qaytaradi (`created = false`).
 */
export async function createOrder(
  actor: Actor,
  body: OrderCreateBody,
  idempotencyKey: string,
): Promise<{ created: boolean; order: Awaited<ReturnType<typeof orderResponse>> }> {
  const hash = requestHashOf(body);
  const prior = await existingByKey(prisma, actor.userId, idempotencyKey, hash);
  if (prior) return { created: false, order: await orderResponse(prisma, prior.id, actor) };
  try {
    const id = await transaction<{ existing?: string; created?: string }>(async (tx) => {
      // Mijoz qulfi: shu mijozdagi parallel yozuvlar ketma-ket; READ COMMITTED da qulfdan keyingi
      // o'qish birinchi so'rov commit qilgan buyurtmani ko'radi.
      await lockClientAndDeal(tx, body.clientId);
      const again = await existingByKey(tx, actor.userId, idempotencyKey, hash);
      if (again) return { existing: again.id };
      const d = await buildDraft(tx, actor, body, 'create');
      const wholesale = actor.segment === 'WHOLESALE';
      const stageSetting = wholesale
        ? await getSetting('orders.wholesaleDealStageId', 'WHOLESALE')
        : null;
      const { dealId } = await ensureActiveDealForOrder(
        d.client.id,
        { amount: d.totalUzs.toFixed(2), ...(stageSetting ? { stageId: stageSetting } : {}) },
        actor,
        { tx },
      );
      if (body.quoteId) {
        const q = await tx.quote.findFirst({
          where: { id: body.quoteId, clientId: d.client.id, deletedAt: null },
          select: { id: true },
        });
        if (!q) throw new AppError('QUOTE_NOT_FOUND');
      }
      const now = new Date();
      const payLines = d.payments?.lines ?? [];
      const accepted = wholesale ? sum(payLines.map((p) => p.amountUzs)) : D(0);
      const order = await tx.order.create({
        data: {
          segment: actor.segment,
          kind: 'STANDARD',
          status: 'NEW',
          clientId: d.client.id,
          dealId,
          vehicleId: d.vehicleId,
          sellerId: actor.userId,
          createdById: actor.userId,
          warehouseId: d.warehouseId,
          rate: d.rate,
          rateSource: d.rateSource,
          totalUzs: d.totalUzs,
          paidUzs: sum(payLines.map((p) => p.amountUzs)),
          acceptedUzs: accepted,
          itemsQuantity: d.itemsQuantity,
          itemsSummary: itemsSummaryOf(d.lines),
          note: body.note ?? null,
          quoteId: body.quoteId ?? null,
          idempotencyKey,
          requestHash: hash,
          ...(wholesale ? { wholesaleStage: 'LIST_RECEIVED', wholesaleStageChangedAt: now } : {}),
          items: {
            createMany: {
              data: d.lines.map((l, i) => ({
                position: i,
                productId: l.productId,
                productCode: l.productCode,
                catalogNumber: l.catalogNumber,
                name: l.name,
                brandId: l.brandId,
                brandName: l.brandName,
                categoryId: l.categoryId,
                unit: l.unit,
                quantity: l.quantity,
                unitPriceUzs: l.price.unitPriceUzs,
                listPriceUzs: l.price.listPriceUzs,
                priceSource: l.price.source,
                priceOriginal: l.price.priceOriginal,
                priceCurrency: l.price.priceCurrency,
                lineTotalUzs: l.lineTotalUzs,
                unitCostUzs: l.unitCostUzs,
              })),
            },
          },
          payments: {
            createMany: {
              data: payLines.map((p) => ({
                method: p.method,
                methodName: p.methodName,
                currency: p.currency,
                amount: p.amount,
                amountUzs: p.amountUzs,
                firmCode: p.firmCode,
                source: 'MANUAL' as const,
                // Optomda to'langan qism darhol qabul qilingan (4.9.1).
                status: wholesale ? ('ACCEPTED' as const) : ('PLANNED' as const),
                createdById: actor.userId,
                ...(wholesale ? { acceptedAt: now } : {}),
              })),
            },
          },
        },
        select: { id: true, number: true },
      });
      if (body.quoteId) {
        await tx.quote.update({ where: { id: body.quoteId }, data: { lastOrderId: order.id } });
      }
      await recordClientEvent(
        {
          clientId: d.client.id,
          dealId,
          actor,
          type: 'order.created',
          data: { orderId: order.id, number: order.number, totalUzs: money(d.totalUzs) },
        },
        { tx },
      );
      const payload = {
        orderId: order.id,
        clientId: d.client.id,
        segment: actor.segment,
        kind: 'STANDARD' as const,
        sellerId: actor.userId,
        totalUzs: money(d.totalUzs),
        isTest: false,
      };
      await publishSales(
        tx,
        'order.created',
        payload,
        orderRooms({ segment: actor.segment, sellerId: actor.userId }),
      );
      // 4.11.3: shu mijozning bog'lanmagan cheklari qayta solishtiriladi (commit'dan keyin).
      later(tx, async () => {
        const { rematchClientReceipts } = await import('./receipts.service.js');
        await rematchClientReceipts(d.client.id);
      });
      return { created: order.id };
    });
    if (id.existing)
      return { created: false, order: await orderResponse(prisma, id.existing, actor) };
    return { created: true, order: await orderResponse(prisma, id.created!, actor) };
  } catch (err) {
    if (isUniqueViolation(err)) {
      const o = await existingByKey(prisma, actor.userId, idempotencyKey, hash);
      if (o) return { created: false, order: await orderResponse(prisma, o.id, actor) };
    }
    throw err;
  }
}

// --- Ro'yxat (4.8.7) ---

interface ListFilter {
  q?: string | undefined;
  sellerId?: string | undefined;
  clientId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

async function listConditions(actor: Actor, f: ListFilter): Promise<Prisma.Sql[] | null> {
  const conds: Prisma.Sql[] = [
    Prisma.sql`o.segment = ${actor.segment}::"Segment"`,
    Prisma.sql`o."clientHidden" = false`,
  ];
  if (!actor.permissions.has('orders.readAll'))
    conds.push(Prisma.sql`o."sellerId" = ${actor.userId}::uuid`);
  else if (f.sellerId) conds.push(Prisma.sql`o."sellerId" = ${f.sellerId}::uuid`);
  if (f.clientId) conds.push(Prisma.sql`o."clientId" = ${f.clientId}::uuid`);
  if (f.from || f.to) {
    const tz = await getCompanyTimezone();
    if (f.from) conds.push(Prisma.sql`o."createdAt" >= ${zonedTimeToUtc(f.from, '00:00', tz)}`);
    if (f.to)
      conds.push(Prisma.sql`o."createdAt" < ${zonedTimeToUtc(addDays(f.to, 1), '00:00', tz)}`);
  }
  if (f.q) {
    const n = parseOrderNumber(f.q);
    if (n !== null) conds.push(Prisma.sql`o.number = ${n}`);
    else {
      const ids = await searchClientIds(f.q, actor.segment, 500);
      if (!ids.length) return null;
      conds.push(Prisma.sql`o."clientId" = ANY(${ids}::uuid[])`);
    }
  }
  return conds;
}

const TAB_SQL = {
  ALL: Prisma.sql`o.status <> 'CANCELLED'`,
  IN_PROGRESS: Prisma.sql`o.status IN ('NEW', 'CONFIRMED')`,
  DELIVERED: Prisma.sql`o.status = 'DELIVERED'`,
  CANCELLED: Prisma.sql`o.status = 'CANCELLED'`,
} as const;

function decodeCursor(c: string | undefined): { t: Date; i: string } | null {
  if (!c) return null;
  try {
    const [t, i] = Buffer.from(c, 'base64url').toString().split('|');
    const d = new Date(t!);
    if (Number.isNaN(d.getTime()) || !/^[0-9a-f-]{36}$/.test(i!)) throw new Error('x');
    return { t: d, i: i! };
  } catch {
    throw validationError({ cursor: ['INVALID'] });
  }
}
const encodeCursor = (t: Date, i: string) =>
  Buffer.from(`${t.toISOString()}|${i}`).toString('base64url');

export async function listOrders(actor: Actor, q: OrderListQuery) {
  if (q.tab === 'CANCELLED' && !actor.permissions.has('orders.deliver'))
    throw new AppError('FORBIDDEN');
  const conds = await listConditions(actor, q);
  if (!conds) return { items: [], nextCursor: null, summary: { count: 0, totalUzs: '0.00' } };
  conds.push(TAB_SQL[q.tab]);
  const summaryConds = [...conds];
  const cur = decodeCursor(q.cursor);
  if (cur) conds.push(Prisma.sql`(o."createdAt", o.id) < (${cur.t}, ${cur.i}::uuid)`);
  const ids = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT o.id FROM "Order" o WHERE ${Prisma.join(conds, ' AND ')}
    ORDER BY o."createdAt" DESC, o.id DESC LIMIT ${q.limit + 1}`;
  const pageIds = ids.slice(0, q.limit).map((r) => r.id);
  const [rows, prefix, agg] = await Promise.all([
    prisma.order.findMany({
      where: { id: { in: pageIds } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        number: true,
        segment: true,
        kind: true,
        status: true,
        createdAt: true,
        externalNumber: true,
        itemsSummary: true,
        totalUzs: true,
        paidUzs: true,
        acceptedUzs: true,
        rate: true,
        warehouse: { select: { id: true, name: true } },
        client: { select: { id: true, name: true } },
        seller: { select: { id: true, name: true } },
        payments: {
          where: { status: { not: 'VOIDED' } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { method: true, methodName: true, currency: true, amount: true, firmCode: true },
        },
      },
    }),
    orderPrefix(),
    // Sahifalashsiz jami: ro'yxat bilan bir xil shartlar (kursorsiz).
    prisma.$queryRaw<Array<{ count: number; total: Prisma.Decimal | null }>>`
      SELECT COUNT(*)::int AS count, SUM(o."totalUzs") AS total
      FROM "Order" o WHERE ${Prisma.join(summaryConds, ' AND ')}`,
  ]);
  const items = rows.map((o) => {
    const t = orderTotals(o);
    return {
      id: o.id,
      number: o.number,
      label: labelOf(prefix, o.number),
      createdAt: o.createdAt,
      externalNumber: o.externalNumber,
      warehouse: o.warehouse,
      client: o.client,
      seller: o.seller,
      itemsSummary: o.itemsSummary,
      totalUzs: t.totalUzs,
      totalUsd: t.totalUsd,
      payments: o.payments.map((p) => ({ ...p, amount: money(p.amount) })),
      ...('debtUzs' in t ? { debtUzs: t.debtUzs } : { discountUzs: t.discountUzs }),
      status: o.status,
      kind: o.kind,
    };
  });
  const last = rows.at(-1);
  return {
    items,
    nextCursor: ids.length > q.limit && last ? encodeCursor(last.createdAt, last.id) : null,
    summary: { count: agg[0]!.count, totalUzs: money(D(agg[0]!.total ?? 0)) },
  };
}

/** `GET /orders/counts` — bitta so'rov, `COUNT(*) FILTER`. */
export async function orderCounts(actor: Actor, f: ListFilter) {
  const conds = await listConditions(actor, f);
  if (!conds) return { all: 0, inProgress: 0, delivered: 0 };
  const rows = await prisma.$queryRaw<
    Array<{ all: number; inProgress: number; delivered: number }>
  >`
    SELECT COUNT(*) FILTER (WHERE o.status <> 'CANCELLED')::int AS "all",
      COUNT(*) FILTER (WHERE o.status IN ('NEW', 'CONFIRMED'))::int AS "inProgress",
      COUNT(*) FILTER (WHERE o.status = 'DELIVERED')::int AS delivered
    FROM "Order" o WHERE ${Prisma.join(conds, ' AND ')}`;
  return rows[0]!;
}

// --- Oyna (4.8.8) ---

/** Xodim buyurtmani ko'ra oladimi: joriy segment (mijoz kartasini ocha oladi, 1.5). */
export async function getOrder(actor: ServiceActor, id: string) {
  const o = await prisma.order.findUnique({ where: { id }, select: { segment: true } });
  if (!o || (isUserActor(actor) && o.segment !== actor.segment))
    throw new AppError('ORDER_NOT_FOUND');
  return orderResponse(prisma, id, actor);
}

export async function patchOrder(
  actor: Actor,
  id: string,
  body: {
    note?: string | null | undefined;
    vehicleId?: string | null | undefined;
    version: number;
  },
) {
  await transaction(async (tx) => {
    const o = await lockOrder(tx, id, actor, body.version);
    if (o.status !== 'NEW')
      throw new AppError('ORDER_INVALID_STATUS', { details: { status: o.status } });
    if (body.vehicleId) {
      const v = await tx.clientVehicle.findFirst({
        where: { id: body.vehicleId, clientId: o.clientId },
        select: { id: true },
      });
      if (!v) throw new AppError('ORDER_VEHICLE_INVALID');
    }
    const data: Prisma.OrderUncheckedUpdateInput = { version: { increment: 1 } };
    const fields: string[] = [];
    if (body.note !== undefined) {
      data.note = body.note;
      fields.push('note');
    }
    if (body.vehicleId !== undefined) {
      data.vehicleId = body.vehicleId;
      fields.push('vehicleId');
    }
    await tx.order.update({ where: { id }, data });
    await writeAudit(tx, metaOfAny(actor), {
      action: 'order.update',
      entityType: 'Order',
      entityId: id,
      after: { note: body.note, vehicleId: body.vehicleId },
    });
    await publishSales(tx, 'order.updated', { orderId: id, fields }, orderRooms(o));
  });
  return orderResponse(prisma, id, actor);
}

/** `orders.findByNumber(q, actor, limit)` (4.17.7) — 4.3 ko'rish filtri bilan. */
export async function findByNumber(q: string, actor: Actor, limit = 4) {
  const n = parseOrderNumber(q);
  if (n === null) return [];
  const rows = await prisma.order.findMany({
    where: {
      number: n,
      segment: actor.segment,
      clientHidden: false,
      ...(actor.permissions.has('orders.readAll') ? {} : { sellerId: actor.userId }),
    },
    take: limit,
    select: { id: true, number: true, clientId: true, client: { select: { name: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    clientId: r.clientId,
    clientName: r.client.name,
  }));
}
