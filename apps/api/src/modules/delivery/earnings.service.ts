import type { Prisma as P } from '../../generated/prisma/client.js';
import type { Actor } from '../../lib/actor.js';
import { isBotActor, type StaffActor } from '../../lib/botActor.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { staff, type PayrollWorksSource } from '../../lib/staff.js';
import { isUserExternalConnected } from '../notifications/external.js';
import { getMasterEarnings, mastersDigest } from '../master/master.service.js';
import { D, money, ZERO } from '../sales/money.js';
import { cashOnHandMap } from './cash.service.js';
import { dayRange, monthRange, today } from './common.js';

/** Kuryer ish haqi va jamlanmalar (8.4.7, 8.8.1, 8.8.3). */

type ByStatus = { courierId: string; status: string; n: bigint; fee: P.Decimal | null };

async function closedAgg(courierIds: string[] | null, from: Date, to: Date, segment?: string) {
  const who = courierIds ? Prisma.sql`AND "courierId" = ANY(${courierIds}::uuid[])` : Prisma.empty;
  const seg = segment ? Prisma.sql`AND segment = ${segment}::"Segment"` : Prisma.empty;
  return prisma.$queryRaw<ByStatus[]>`
    SELECT "courierId", status::text AS status, count(*) AS n, sum("feeUzs") AS fee FROM "Delivery"
    WHERE status IN ('DELIVERED', 'RETURNED') AND "closedAt" >= ${from} AND "closedAt" < ${to} ${who} ${seg}
    GROUP BY "courierId", status`;
}

const pickAgg = (rows: ByStatus[], courierId: string, status: string) =>
  rows.find((r) => r.courierId === courierId && r.status === status);

/** `getCourierEarnings(userId, month)` (8.4.7). Oy — `closedAt` bo'yicha (8.2.2). */
export async function getCourierEarnings(userId: string, month: string) {
  const r = await monthRange(month);
  const [items, counts, handovers, cash] = await Promise.all([
    prisma.delivery.findMany({
      where: {
        courierId: userId,
        status: { in: ['DELIVERED', 'RETURNED'] },
        closedAt: { gte: r.from, lt: r.to },
      },
      orderBy: [{ closedAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.$queryRaw<Array<{ onRoute: bigint; cancelled: bigint }>>`
      SELECT
        count(*) FILTER (WHERE status = 'ON_ROUTE' AND "createdAt" >= ${r.from} AND "createdAt" < ${r.to}) AS "onRoute",
        count(*) FILTER (WHERE status = 'CANCELLED' AND "cancelledAt" >= ${r.from} AND "cancelledAt" < ${r.to}) AS cancelled
      FROM "Delivery" WHERE "courierId" = ${userId}::uuid`,
    prisma.courierCashHandover.findMany({
      where: { courierId: userId, deletedAt: null, receivedAt: { gte: r.from, lt: r.to } },
      orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
    }),
    cashOnHandMap([userId]),
  ]);
  const people = await prisma.user.findMany({
    where: { id: { in: [...new Set(handovers.map((h) => h.receivedById))] } },
    select: { id: true, name: true },
  });
  const clients = await prisma.client.findMany({
    where: { id: { in: [...new Set(items.map((i) => i.clientId))] } },
    select: { id: true, name: true },
  });
  const pn = new Map(people.map((p) => [p.id, p.name]));
  const cn = new Map(clients.map((c) => [c.id, c.name]));
  let deliveredCount = 0;
  let returnedCount = 0;
  let deliveredFee = ZERO;
  let returnedFee = ZERO;
  for (const d of items) {
    if (d.status === 'DELIVERED') {
      deliveredCount++;
      deliveredFee = deliveredFee.plus(D(d.feeUzs));
    } else {
      returnedCount++;
      returnedFee = returnedFee.plus(D(d.feeUzs));
    }
  }
  return {
    userId,
    month,
    deliveredCount,
    deliveredFeeUzs: money(deliveredFee),
    returnedCount,
    returnedFeeUzs: money(returnedFee),
    onRouteCount: Number(counts[0]?.onRoute ?? 0),
    cancelledCount: Number(counts[0]?.cancelled ?? 0),
    feeTotalUzs: money(deliveredFee.plus(returnedFee)),
    items: items.map((d) => ({
      deliveryId: d.id,
      code: d.code,
      closedAt: d.closedAt,
      orderId: d.orderId,
      orderLabel: d.orderLabel,
      clientName: cn.get(d.clientId) ?? null,
      zoneName: d.zoneName,
      status: d.status,
      ...(d.status === 'RETURNED'
        ? { returnReason: { code: d.returnReasonCode, text: d.returnReasonText } }
        : {}),
      cashCollectedUzs: money(d.cashCollectedUzs),
      feeUzs: money(d.feeUzs),
    })),
    handovers: handovers.map((h) => ({
      id: h.id,
      amountUzs: money(h.amountUzs),
      receivedAt: h.receivedAt,
      receivedBy: { id: h.receivedById, name: pn.get(h.receivedById) ?? null },
    })),
    cashOnHandUzs: money(cash.get(userId) ?? ZERO),
  };
}

/** `getCourierDaySummary(userId, date)` (8.8.3): «Ketdim» javobi va bot «📊 Bugun». */
export async function getCourierDaySummary(userId: string, date: string) {
  const r = await dayRange(date);
  const [agg, onRoute, cash] = await Promise.all([
    closedAgg([userId], r.from, r.to),
    prisma.delivery.count({ where: { courierId: userId, status: 'ON_ROUTE' } }),
    cashOnHandMap([userId]),
  ]);
  const del = pickAgg(agg, userId, 'DELIVERED');
  const ret = pickAgg(agg, userId, 'RETURNED');
  return {
    deliveredCount: Number(del?.n ?? 0),
    returnedCount: Number(ret?.n ?? 0),
    feeUzs: money(D(del?.fee).plus(D(ret?.fee))),
    onRouteCount: onRoute,
    cashOnHandUzs: money(cash.get(userId) ?? ZERO),
  };
}

/** `countOnRoute()` (8.8.3): 10:30 «Jamoa» jamlanmasi. */
export async function countOnRoute(segment?: string): Promise<number> {
  return prisma.delivery.count({
    where: {
      status: 'ON_ROUTE',
      ...(segment ? { segment: segment as 'RETAIL' | 'WHOLESALE' } : {}),
    },
  });
}

async function couriersForDigest() {
  return prisma.user.findMany({
    where: { role: 'COURIER', isActive: true, deletedAt: null },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true },
  });
}

/** `getDailyDigest(date)` (8.8.3): 19:30 jamlanma (6-modul hisobot generatori oladi). */
export async function getDailyDigest(date: string) {
  const couriers = await couriersForDigest();
  const ids = couriers.map((c) => c.id);
  const r = await dayRange(date);
  const [agg, cash, onRouteCount, masters] = await Promise.all([
    ids.length ? closedAgg(ids, r.from, r.to) : Promise.resolve([] as ByStatus[]),
    cashOnHandMap(ids),
    countOnRoute(),
    mastersDigest(date),
  ]);
  return {
    couriers: couriers.map((c) => {
      const del = pickAgg(agg, c.id, 'DELIVERED');
      const ret = pickAgg(agg, c.id, 'RETURNED');
      return {
        userId: c.id,
        name: c.name,
        deliveredCount: Number(del?.n ?? 0),
        returnedCount: Number(ret?.n ?? 0),
        feeUzs: money(D(del?.fee).plus(D(ret?.fee))),
        cashOnHandUzs: money(cash.get(c.id) ?? ZERO),
      };
    }),
    onRouteCount,
    masters,
  };
}

/**
 * `getCouriersOverview(actor)` (8.8.1): bitta agregat so'rov (`Delivery GROUP BY courierId` +
 * handover agregati). `onRoute`, `deliveredToday`, `returnedToday` — segment bo'yicha; qo'ldagi
 * pul segmentga qaramaydi (kuryerning haqiqiy puli).
 */
export async function getCouriersOverview(actor: StaffActor | Actor) {
  const segment = isBotActor(actor) ? null : actor.segment;
  const r = await dayRange();
  const seg = segment ? Prisma.sql`AND d.segment = ${segment}::"Segment"` : Prisma.empty;
  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      name: string;
      isActive: boolean;
      onRoute: bigint;
      deliveredToday: bigint;
      returnedToday: bigint;
      collected: P.Decimal | null;
      handed: P.Decimal | null;
    }>
  >`
    WITH agg AS (
      SELECT d."courierId",
        count(*) FILTER (WHERE d.status = 'ON_ROUTE' ${seg}) AS "onRoute",
        count(*) FILTER (WHERE d.status = 'DELIVERED' AND d."closedAt" >= ${r.from} AND d."closedAt" < ${r.to} ${seg}) AS "deliveredToday",
        count(*) FILTER (WHERE d.status = 'RETURNED' AND d."closedAt" >= ${r.from} AND d."closedAt" < ${r.to} ${seg}) AS "returnedToday",
        sum(d."cashCollectedUzs") FILTER (WHERE d.status = 'DELIVERED') AS collected
      FROM "Delivery" d
      WHERE d.status = 'ON_ROUTE' OR d.status = 'DELIVERED' OR (d.status = 'RETURNED' AND d."closedAt" >= ${r.from})
      GROUP BY d."courierId"
    ), hand AS (
      SELECT "courierId", sum("amountUzs") AS handed FROM "CourierCashHandover"
      WHERE "deletedAt" IS NULL GROUP BY "courierId"
    )
    SELECT u.id, u.name, (u."isActive" AND u."deletedAt" IS NULL) AS "isActive",
      COALESCE(a."onRoute", 0) AS "onRoute", COALESCE(a."deliveredToday", 0) AS "deliveredToday",
      COALESCE(a."returnedToday", 0) AS "returnedToday", a.collected, h.handed
    FROM "User" u
    LEFT JOIN agg a ON a."courierId" = u.id
    LEFT JOIN hand h ON h."courierId" = u.id
    WHERE u.role = 'COURIER'
    ORDER BY u.name, u.id`;
  const list = rows
    .map((x) => ({ ...x, cash: D(x.collected).minus(D(x.handed)) }))
    .filter((x) => x.isActive || Number(x.onRoute) > 0 || !x.cash.isZero());
  const attendance = await staff.getTodayAttendance(
    list.map((x) => x.id),
    r.date,
  );
  const couriers = await Promise.all(
    list.map(async (x) => {
      const a = attendance.get(x.id);
      return {
        id: x.id,
        name: x.name,
        isActive: x.isActive,
        botLinked: await isUserExternalConnected(x.id),
        attendance: a ?? null,
        onRouteCount: Number(x.onRoute),
        deliveredToday: Number(x.deliveredToday),
        returnedToday: Number(x.returnedToday),
        cashOnHandUzs: money(x.cash),
      };
    }),
  );
  return {
    metrics: {
      onRoute: couriers.reduce((s, c) => s + c.onRouteCount, 0),
      deliveredToday: couriers.reduce((s, c) => s + c.deliveredToday, 0),
      returnedToday: couriers.reduce((s, c) => s + c.returnedToday, 0),
      cashOnHandTotalUzs: money(list.reduce((s, x) => s.plus(x.cash), ZERO)),
    },
    couriers,
  };
}

/**
 * Oylik manbasi `WORKS` (S.2.12, 8.8.3). Kuryer: `totalUzs = feeTotalUzs`, `pendingUzs = 0`;
 * usta: `totalUzs = approvedSumUzs`, kutayotganlar alohida.
 */
export const worksSource: PayrollWorksSource = {
  async getMonthWorks({ userIds, month }) {
    const users = await prisma.user.findMany({
      where: { id: { in: [...new Set(userIds)] } },
      select: { id: true, role: true },
    });
    const out: Awaited<ReturnType<PayrollWorksSource['getMonthWorks']>> = {};
    for (const u of users) {
      if (u.role === 'COURIER') {
        const e = await getCourierEarnings(u.id, month);
        out[u.id] = {
          totalUzs: D(e.feeTotalUzs),
          pendingUzs: ZERO,
          pendingCount: 0,
          items: e.items.map((i) => ({
            id: i.deliveryId,
            at: i.closedAt!,
            title: `#${i.code} · ${i.clientName ?? ''}`.trim(),
            amountUzs: D(i.feeUzs),
            status: i.status,
          })),
        };
      } else if (u.role === 'MASTER') {
        const e = await getMasterEarnings(u.id, month);
        out[u.id] = {
          totalUzs: D(e.approvedSumUzs),
          pendingUzs: D(e.pendingSumUzs),
          pendingCount: e.pendingCount,
          items: e.items.map((i) => ({
            id: i.id,
            at: i.workedAt,
            title: i.title,
            amountUzs: D(i.amountUzs),
            status: i.status,
            ...(i.createdBy.name ? { addedBy: i.createdBy.name } : {}),
          })),
        };
      }
    }
    return out;
  },
};

export { today };
