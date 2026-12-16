import type { Segment } from '@azauto/shared';
import { Prisma, prisma, type Tx } from '../../../lib/prisma.js';
import { SOURCE_KEY_SQL } from './deals.js';

/**
 * 4-modul jadvallari (`Order`, `OrderPayment`) — faqat o'qish (7.2.3, S.1.2).
 * To'langan summa 4-moduldagi kabi: `PLANNED` va `ACCEPTED` qatorlar (`VOIDED` — bekor qilingan
 * to'lov, sanalmaydi; `recalcOrderMoney` bilan bir xil ta'rif). Hisobga faqat `isTest = false`.
 */

const PAID = Prisma.sql`p.status IN ('PLANNED', 'ACCEPTED')`;

/** 7.4.3 `AnOrderDay` va `AnPaymentDay`: bitta `(segment, kun)`. */
export async function fillOrderDay(
  tx: Tx,
  segment: Segment,
  day: string,
  from: Date,
  to: Date,
): Promise<void> {
  await tx.$executeRaw`DELETE FROM "AnOrderDay" WHERE segment = ${segment}::"Segment" AND day = ${day}::date`;
  await tx.$executeRaw`DELETE FROM "AnPaymentDay" WHERE segment = ${segment}::"Segment" AND day = ${day}::date`;
  await tx.$executeRaw`
    INSERT INTO "AnOrderDay" (segment, day, "sellerKey", "sourceKey", orders, "totalUzs", "paidUzs", "shortfallUzs")
    SELECT o.segment, ${day}::date, COALESCE(o."sellerId"::text, 'NONE'), ${SOURCE_KEY_SQL},
      COUNT(*)::int, SUM(o."totalUzs"), SUM(pay.paid), SUM(GREATEST(o."totalUzs" - pay.paid, 0))
    FROM "Order" o
    JOIN "Client" c ON c.id = o."clientId" AND c."deletedAt" IS NULL
    LEFT JOIN "LeadSource" ls ON ls.id = c."leadSourceId"
    CROSS JOIN LATERAL (
      SELECT COALESCE(SUM(p."amountUzs"), 0) AS paid FROM "OrderPayment" p
      WHERE p."orderId" = o.id AND ${PAID}
    ) pay
    WHERE o.segment = ${segment}::"Segment" AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
      AND o.status <> 'CANCELLED' AND o."isTest" = false
    GROUP BY 1, 3, 4`;
  await tx.$executeRaw`
    INSERT INTO "AnPaymentDay" (segment, day, "sellerKey", "methodCode", "firmName", "amountUzs", payments)
    SELECT o.segment, ${day}::date, COALESCE(o."sellerId"::text, 'NONE'), p.method,
      COALESCE(p."firmCode", ''), SUM(p."amountUzs"), COUNT(*)::int
    FROM "Order" o
    JOIN "Client" c ON c.id = o."clientId" AND c."deletedAt" IS NULL
    JOIN "OrderPayment" p ON p."orderId" = o.id AND ${PAID}
    WHERE o.segment = ${segment}::"Segment" AND o."createdAt" >= ${from} AND o."createdAt" < ${to}
      AND o.status <> 'CANCELLED' AND o."isTest" = false
    GROUP BY 1, 3, 4, 5`;
}

/** 7.4.4/1: `Order.updatedAt > watermark` → buyurtma yaratilgan kun «iflos». */
export async function markDirtyFromOrders(since: Date, tz: string): Promise<number> {
  return prisma.$executeRaw`
    INSERT INTO "AnDirty" (key, kind, segment, day)
    SELECT DISTINCT 'ORDER_DAY:' || o.segment::text || ':' || ((o."createdAt" AT TIME ZONE ${tz})::date)::text,
      'ORDER_DAY', o.segment, (o."createdAt" AT TIME ZONE ${tz})::date
    FROM "Order" o WHERE o."updatedAt" > ${since}
    ON CONFLICT DO NOTHING`;
}

// --- Global qidiruv (7.6.3) ---

export interface OrderHit {
  id: string;
  number: number;
  clientId: string;
  clientName: string;
  totalUzs: string;
  status: string;
  createdAt: Date;
}

/**
 * Raqami `digits` bilan boshlanadigan buyurtmalar: aniq mos kelgani birinchi, keyin so'nggilari.
 * `number::text LIKE 'd%'` ifoda indeksi o'rniga bir xil ma'noli raqam oraliqlari (`d`, `d0–d9`,
 * `d00–d99`, …) — `Order.number` noyob indeksidan foydalanadi (Prisma sxemasida ifoda indeksi
 * yozilmaydi va keyingi `migrate dev` uni o'chirib yuborardi).
 * Ko'rinish 4-moduldagi kabi (`orders.findByNumber`): `orders.readAll` bo'lmasa faqat o'z sotgani.
 */
export async function searchOrdersByNumberPrefix(
  segment: Segment,
  digits: string,
  sellerId: string | null,
  limit = 4,
): Promise<OrderHit[]> {
  // Buyurtma raqami noldan boshlanmaydi: `0…` prefiksiga mos raqam yo'q (aks holda `0` hammasini olardi).
  if (digits.startsWith('0')) return [];
  const d = Number(digits);
  const ranges: Prisma.Sql[] = [Prisma.sql`o.number = ${d}`];
  let lo = d;
  let hi = d;
  for (let len = digits.length + 1; len <= 9; len += 1) {
    lo *= 10;
    hi = hi * 10 + 9;
    if (lo > 2_147_483_647) break;
    ranges.push(Prisma.sql`o.number BETWEEN ${lo} AND ${Math.min(hi, 2_147_483_647)}`);
  }
  const seller = sellerId ? Prisma.sql`AND o."sellerId" = ${sellerId}::uuid` : Prisma.empty;
  return prisma.$queryRaw<OrderHit[]>`
    SELECT o.id, o.number, o."clientId", c.name AS "clientName", o."totalUzs"::text AS "totalUzs",
      o.status::text AS status, o."createdAt"
    FROM "Order" o JOIN "Client" c ON c.id = o."clientId" AND c."deletedAt" IS NULL
    WHERE o.segment = ${segment}::"Segment" AND o.status <> 'CANCELLED' AND NOT o."clientHidden"
      AND (${Prisma.join(ranges, ' OR ')}) ${seller}
    ORDER BY (o.number = ${d}) DESC, o.number DESC
    LIMIT ${limit}`;
}
