import type { Segment } from '@azauto/shared';
import { type Actor, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { Prisma, prisma, withTx, type Tx } from '../../lib/prisma.js';
import { addDays, localDate, zonedTimeToUtc } from '../../lib/time.js';
import { getClientDefaultAddress } from '../clients/clients.service.js';
import { getCompanyTimezone } from '../settings/settings.service.js';
import { D, money, qtyOut } from './money.js';
import { labelOf, orderPrefix } from './orders.core.js';
import { paidRatio } from './orders.money.js';

/** «Xaridlar» tab, mijoz balansi, boshqa modullar uchun o'qish servislari (4.16, 4.17). */

/** Mijozning optom nasiyasi (4.9.5) — bitta so'rov. */
export async function clientDebtUzs(clientId: string, db: Tx | typeof prisma = prisma) {
  const r = await db.$queryRaw<[{ s: string }]>`
    SELECT COALESCE(SUM(GREATEST("totalUzs" - "acceptedUzs", 0)), 0)::text AS s FROM "Order"
    WHERE "clientId" = ${clientId}::uuid AND segment = 'WHOLESALE' AND status <> 'CANCELLED'`;
  return D(r[0].s);
}

/** `GET /clients/:id/purchases` (4.16.1): mijoz kartasini ocha oladigan xodim (1.5). */
export async function clientPurchases(
  actor: Actor,
  clientId: string,
  q: { cursor?: string | undefined; limit: number },
) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, deletedAt: null, segment: actor.segment },
    select: { id: true, purchasesCount: true, purchasesSumUzs: true },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  const prefix = await orderPrefix();
  const [last, debt, rows, quotes] = await Promise.all([
    prisma.order.findFirst({
      where: { clientId, status: 'DELIVERED', isTest: false },
      orderBy: { deliveredAt: 'desc' },
      select: { deliveredAt: true },
    }),
    clientDebtUzs(clientId),
    prisma.order.findMany({
      where: { clientId, ...(q.cursor ? { id: { lt: q.cursor } } : {}) },
      orderBy: { id: 'desc' },
      take: q.limit + 1,
      select: {
        id: true,
        number: true,
        status: true,
        kind: true,
        segment: true,
        createdAt: true,
        deliveredAt: true,
        itemsSummary: true,
        totalUzs: true,
        acceptedUzs: true,
      },
    }),
    prisma.quote.findMany({
      where: { clientId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        totalUzs: true,
        createdAt: true,
        createdById: true,
        lastOrderId: true,
        _count: { select: { items: true } },
      },
    }),
  ]);
  const page = rows.slice(0, q.limit);
  return {
    summary: {
      count: c.purchasesCount,
      sumUzs: money(c.purchasesSumUzs),
      lastPurchaseAt: last?.deliveredAt ?? null,
      debtUzs: money(debt),
    },
    orders: {
      items: page.map((o) => ({
        ...o,
        label: labelOf(prefix, o.number),
        totalUzs: money(o.totalUzs),
        acceptedUzs: money(o.acceptedUzs),
      })),
      nextCursor: rows.length > q.limit ? (page.at(-1)?.id ?? null) : null,
    },
    quotes: quotes.map((x) => ({
      id: x.id,
      totalUzs: money(x.totalUzs),
      createdAt: x.createdAt,
      createdById: x.createdById,
      lastOrderId: x.lastOrderId,
      itemsCount: x._count.items,
    })),
  };
}

/** `getClientBalance` (4.17.8): 1C snapshot bo'lsa shu, aks holda optom nasiyalari. */
export async function getClientBalance(clientId: string) {
  const ext = await prisma.clientExternalBalance.findUnique({ where: { clientId } });
  if (ext) {
    return {
      balanceUzs: money(ext.balanceUzs),
      ...(ext.balanceUsd ? { balanceUsd: money(ext.balanceUsd) } : {}),
      source: 'ONE_C' as const,
    };
  }
  return { balanceUzs: money(await clientDebtUzs(clientId)), source: 'ORDERS' as const };
}

/** `clientBalances.upsertExternal` (4.17.6): 1C qarz qoldiqlari snapshot'i. */
export async function upsertExternalBalances(
  rows: Array<{ clientId: string; balanceUzs: string; balanceUsd?: string | null }>,
  opts: { tx?: Tx } = {},
) {
  const now = new Date();
  await withTx(opts.tx, async (tx) => {
    for (const r of [...rows].sort((a, b) => a.clientId.localeCompare(b.clientId))) {
      await tx.clientExternalBalance.upsert({
        where: { clientId: r.clientId },
        create: {
          clientId: r.clientId,
          balanceUzs: r.balanceUzs,
          balanceUsd: r.balanceUsd ?? null,
          syncedAt: now,
        },
        update: { balanceUzs: r.balanceUzs, balanceUsd: r.balanceUsd ?? null, syncedAt: now },
      });
    }
  });
  return { count: rows.length };
}

/**
 * `getReconciliation(clientId, from, to)` (4.17.8): solishtirma dalolatnoma. Qatorlar — buyurtma
 * (qarz +) va qabul qilingan to'lov (qarz −); bekor qilinganlar kirmaydi.
 */
export async function getReconciliation(clientId: string, from: Date, to: Date) {
  const rows = await prisma.$queryRaw<
    Array<{
      at: Date;
      type: 'ORDER' | 'PAYMENT';
      orderId: string;
      number: number;
      amountUzs: string;
      method: string | null;
    }>
  >`SELECT * FROM (
      SELECT o."createdAt" AS at, 'ORDER' AS type, o.id AS "orderId", o.number, o."totalUzs"::text AS "amountUzs", NULL AS method
      FROM "Order" o WHERE o."clientId" = ${clientId}::uuid AND o.status <> 'CANCELLED'
      UNION ALL
      SELECT COALESCE(p."acceptedAt", p."createdAt"), 'PAYMENT', o.id, o.number, p."amountUzs"::text, p.method
      FROM "OrderPayment" p JOIN "Order" o ON o.id = p."orderId"
      WHERE o."clientId" = ${clientId}::uuid AND o.status <> 'CANCELLED' AND p.status = 'ACCEPTED'
    ) t WHERE t.at < ${to} ORDER BY t.at, t.type DESC, t."orderId"`;
  let opening = D(0);
  const inRange: Array<{
    at: Date;
    type: string;
    orderId: string;
    number: number;
    amountUzs: string;
    method: string | null;
    balanceUzs: string;
  }> = [];
  let bal = D(0);
  for (const r of rows) {
    const delta = r.type === 'ORDER' ? D(r.amountUzs) : D(r.amountUzs).negated();
    if (r.at < from) {
      opening = opening.plus(delta);
      bal = opening;
      continue;
    }
    bal = bal.plus(delta);
    inRange.push({ ...r, amountUzs: money(r.amountUzs), balanceUzs: money(bal) });
  }
  return { openingBalanceUzs: money(opening), rows: inRange, closingBalanceUzs: money(bal) };
}

/** `orders.payrollLines` (4.17.4, S.3.5). */
export async function payrollLines(input: { sellerIds: string[]; from: Date; to: Date }) {
  const orders = await prisma.order.findMany({
    where: {
      sellerId: { in: input.sellerIds },
      status: { in: ['CONFIRMED', 'DELIVERED'] },
      isTest: false,
      createdAt: { gte: input.from, lt: input.to },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      number: true,
      createdAt: true,
      sellerId: true,
      status: true,
      totalUzs: true,
      paidUzs: true,
      acceptedUzs: true,
      items: {
        orderBy: { position: 'asc' },
        select: {
          brandId: true,
          brandName: true,
          quantity: true,
          unitPriceUzs: true,
          lineTotalUzs: true,
        },
      },
    },
  });
  return orders.map((o) => ({
    orderId: o.id,
    number: o.number,
    createdAt: o.createdAt,
    sellerId: o.sellerId,
    status: o.status,
    totalUzs: money(o.totalUzs),
    paidUzs: money(o.paidUzs),
    acceptedUzs: money(o.acceptedUzs),
    paidRatio: paidRatio(D(o.totalUzs), D(o.acceptedUzs)).toDecimalPlaces(6).toString(),
    lines: o.items.map((i) => ({
      brandId: i.brandId,
      brandName: i.brandName,
      quantity: qtyOut(i.quantity),
      unitPriceUzs: money(i.unitPriceUzs),
      lineTotalUzs: money(i.lineTotalUzs),
    })),
  }));
}

/**
 * `orders.salesDayStats({ segment, date, sellerIds? })` (S.3.5, 6-modul kunlik hisobot): kun
 * (`YYYY-MM-DD`, kompaniya vaqt zonasida) ichida yaratilgan, bekor qilinmagan, `isTest = false`
 * buyurtmalar sotuvchi bo'yicha: soni va summasi. Sotuvchisiz («Do'kon») buyurtmalar
 * `sellerId = null` qatorida; `sellerIds` berilsa faqat shular.
 */
export async function salesDayStats(input: {
  segment: Segment;
  date: string | Date;
  sellerIds?: string[] | undefined;
}): Promise<{ bySeller: Array<{ sellerId: string | null; count: number; sumUzs: string }> }> {
  const tz = await getCompanyTimezone();
  const day = typeof input.date === 'string' ? input.date : localDate(input.date, tz);
  const fromAt = zonedTimeToUtc(day, '00:00', tz);
  const toAt = zonedTimeToUtc(addDays(day, 1), '00:00', tz);
  const rows = await prisma.$queryRaw<Array<{ sellerId: string | null; n: number; s: string }>>`
    SELECT "sellerId", COUNT(*)::int AS n, COALESCE(SUM("totalUzs"), 0)::text AS s FROM "Order"
    WHERE segment = ${input.segment}::"Segment" AND status <> 'CANCELLED' AND "isTest" = false
      AND "createdAt" >= ${fromAt} AND "createdAt" < ${toAt}
      ${input.sellerIds ? Prisma.sql`AND "sellerId" = ANY(${input.sellerIds}::uuid[])` : Prisma.empty}
    GROUP BY "sellerId" ORDER BY "sellerId" NULLS LAST`;
  return {
    bySeller: rows.map((r) => ({ sellerId: r.sellerId, count: r.n, sumUzs: money(r.s) })),
  };
}

/** `orders.getDeliveryContext(orderId, actor)` (4.17.5). */
export async function getDeliveryContext(orderId: string, actor: ServiceActor) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      number: true,
      segment: true,
      status: true,
      clientId: true,
      totalUzs: true,
      paidUzs: true,
      acceptedUzs: true,
      client: {
        select: {
          name: true,
          phones: { orderBy: { position: 'asc' }, take: 1, select: { e164: true } },
        },
      },
      items: { orderBy: { position: 'asc' }, select: { name: true, quantity: true } },
    },
  });
  if (!o || ('segment' in actor && o.segment !== actor.segment))
    throw new AppError('ORDER_NOT_FOUND');
  const [prefix, addr] = await Promise.all([orderPrefix(), getClientDefaultAddress(o.clientId)]);
  return {
    orderId: o.id,
    number: o.number,
    label: labelOf(prefix, o.number),
    segment: o.segment,
    deliverable: o.status !== 'CANCELLED',
    clientId: o.clientId,
    clientName: o.client.name,
    phone: o.client.phones[0]?.e164 ?? null,
    address: addr ? { lat: addr.lat, lng: addr.lng, label: addr.label } : null,
    items: o.items.map((i) => ({ name: i.name, qty: qtyOut(i.quantity) })),
    totalUzs: money(o.totalUzs),
    cashToCollectUzs: money(D(o.paidUzs).minus(o.acceptedUzs)),
  };
}
