import type { Segment } from '@azauto/shared';
import { Prisma, prisma, type Db, type Tx } from '../../../lib/prisma.js';

/**
 * 1-modul jadvallari (`Deal`, `Client`, `LeadSource`, `ClientEvent`, `PipelineStage`) — faqat
 * o'qish (7.2.3, S.1.2). Ustun nomi o'zgarsa faqat shu fayl o'zgaradi.
 */

/** 7.4.2: manba kaliti. `c` = `Client`, `ls` = `LeadSource`. */
export const SOURCE_KEY_SQL = Prisma.sql`CASE
  WHEN NULLIF(btrim(c."sourceCode"), '') IS NOT NULL THEN 'code:' || lower(btrim(c."sourceCode"))
  WHEN ls.id IS NOT NULL THEN 'ls:' || COALESCE(ls.kind::text, ls.type::text || COALESCE(':' || ls.channel::text, ''))
  ELSE 'unknown'
END`;

/** 7.4.3 `AnDealDay`: bitta `(segment, kun)` qayta to'ldiriladi (chaqiruvchi tranzaksiyasida). */
export async function fillDealDay(
  tx: Tx,
  segment: Segment,
  day: string,
  from: Date,
  to: Date,
): Promise<void> {
  await tx.$executeRaw`DELETE FROM "AnDealDay" WHERE segment = ${segment}::"Segment" AND day = ${day}::date`;
  await tx.$executeRaw`
    INSERT INTO "AnDealDay" (segment, day, "ownerKey", "sourceKey", bucket, "reasonKey", deals)
    SELECT d.segment, ${day}::date, COALESCE(c."ownerId"::text, 'NONE'), ${SOURCE_KEY_SQL},
      CASE WHEN d.status = 'OPEN' THEN COALESCE(d."stageId"::text, 'UNSORTED') ELSE d.status::text END,
      CASE WHEN d.status = 'LOST' THEN COALESCE(d."lostReasonCode", '') ELSE '' END,
      COUNT(*)::int
    FROM "Deal" d
    JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
    LEFT JOIN "LeadSource" ls ON ls.id = c."leadSourceId"
    WHERE d.segment = ${segment}::"Segment" AND d."createdAt" >= ${from} AND d."createdAt" < ${to}
      AND NOT (d.status = 'LOST' AND d."lostReasonCode" IS NOT DISTINCT FROM 'MERGED')
    GROUP BY 1, 3, 4, 5, 6`;
}

/**
 * 7.4.4/1: o'zgarishlar oqimidan «iflos» murojaat va buyurtma kunlarini belgilash. `deal.*`
 * hodisasi (`dealId` bilan) — shu murojaat. `dealId` yo'q yoki mijoz darajasidagi hodisa
 * (`client.*`: mas'ul, manba, savat, segment) — mijozning hamma murojaati va buyurtmasi:
 * `client.owner_changed` murojaat olinganda `dealId` bilan yoziladi, lekin `ownerKey` mijozning
 * **hamma** murojaatiga ta'sir qiladi. `client.segment_moved` da eski segment kuni ham.
 */
export async function markDirtyFromClientEvents(since: Date, tz: string): Promise<number> {
  return prisma.$executeRaw`
    WITH ev AS (
      SELECT DISTINCT "clientId", "dealId", type, data->>'from' AS from_seg,
        ("dealId" IS NULL OR type LIKE 'client.%') AS whole
      FROM "ClientEvent" WHERE "createdAt" > ${since}
    ),
    dd AS (
      SELECT d.segment::text AS seg, d."createdAt" AS at FROM ev JOIN "Deal" d ON d.id = ev."dealId"
      UNION
      SELECT d.segment::text, d."createdAt" FROM ev JOIN "Deal" d ON d."clientId" = ev."clientId"
      WHERE ev.whole
      UNION
      SELECT ev.from_seg, d."createdAt" FROM ev JOIN "Deal" d ON d."clientId" = ev."clientId"
      WHERE ev.type = 'client.segment_moved' AND ev.from_seg IN ('RETAIL', 'WHOLESALE')
    ),
    od AS (
      SELECT o.segment::text AS seg, o."createdAt" AS at FROM ev JOIN "Order" o ON o."clientId" = ev."clientId"
      WHERE ev.whole
    ),
    marks AS (
      SELECT DISTINCT 'DEAL_DAY' AS kind, seg, (at AT TIME ZONE ${tz})::date AS day FROM dd
      UNION
      SELECT DISTINCT 'ORDER_DAY', seg, (at AT TIME ZONE ${tz})::date FROM od
    )
    INSERT INTO "AnDirty" (key, kind, segment, day)
    SELECT kind || ':' || seg || ':' || day::text, kind, seg::"Segment", day FROM marks
    ON CONFLICT DO NOTHING`;
}

/** 7.4.5: oqimdagi yangi murojaatlar (`deal.created`) — birinchi javob nomzodlari. */
export async function newDealIdsSince(since: Date): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT DISTINCT e."dealId" AS id FROM "ClientEvent" e
    LEFT JOIN "AnFirstResponse" f ON f."dealId" = e."dealId"
    WHERE e."createdAt" > ${since} AND e.type = 'deal.created' AND e."dealId" IS NOT NULL
      AND f."respondedAt" IS NULL`;
  return rows.map((r) => r.id);
}

/** Davrdagi murojaatlar (to'liq qayta hisoblash uchun birinchi javob nomzodlari). */
export async function dealIdsCreatedBetween(
  from: Date,
  to: Date,
  afterId: string | null,
  limit: number,
): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT d.id FROM "Deal" d
    WHERE d."createdAt" >= ${from} AND d."createdAt" < ${to}
      AND (${afterId}::uuid IS NULL OR d.id > ${afterId}::uuid)
    ORDER BY d.id LIMIT ${limit}`;
  return rows.map((r) => r.id);
}

/** Eng eski murojaat yoki buyurtma sanasi (to'liq qayta hisoblash oralig'i). */
export async function oldestActivityAt(): Promise<Date | null> {
  const [r] = await prisma.$queryRaw<Array<{ at: Date | null }>>`
    SELECT LEAST((SELECT min("createdAt") FROM "Deal"), (SELECT min("createdAt") FROM "Order")) AS at`;
  return r?.at ?? null;
}

/** Joriy bosqichlar (voronka meta'si va `FOLLOW_UP` roli). */
export function listStagesMeta(segment: Segment, db: Db = prisma) {
  return db.pipelineStage.findMany({
    where: { segment },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      position: true,
      nameUz: true,
      nameRu: true,
      color: true,
      role: true,
      isDeleted: true,
    },
  });
}

/** 7.3.9 `UNSORTED_WAITING`: hozir «Yangi kelganlar»da mas'ulsiz turgan murojaatlar (jonli). */
export async function liveUnsortedCount(segment: Segment): Promise<number> {
  const [r] = await prisma.$queryRaw<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM "Deal" d
    JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
    WHERE d.segment = ${segment}::"Segment" AND d.status = 'UNSORTED' AND c."ownerId" IS NULL`;
  return r?.n ?? 0;
}

// --- Ish stoli (7.5.3) ---

export interface DealsBlockRow {
  byStage: Array<{ stageId: string; count: number }>;
  needsReplyCount: number;
  unsortedCount: number;
  newToday: number;
  wonToday: number;
}

export async function dealsBlock(
  segment: Segment,
  ownerId: string | null,
  dayStart: Date,
): Promise<DealsBlockRow> {
  const own = ownerId ? Prisma.sql`AND c."ownerId" = ${ownerId}::uuid` : Prisma.empty;
  const [byStage, needs, unsorted, created, won] = await Promise.all([
    prisma.$queryRaw<Array<{ stageId: string; count: number }>>`
      SELECT d."stageId", COUNT(*)::int AS count FROM "Deal" d
      JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
      WHERE d.segment = ${segment}::"Segment" AND d.status = 'OPEN' ${own}
      GROUP BY d."stageId"`,
    prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM "Deal" d
      JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
      WHERE d.segment = ${segment}::"Segment" AND d.status IN ('OPEN', 'UNSORTED') AND d."needsReply" ${own}`,
    prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM "Deal" d
      JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
      WHERE d.segment = ${segment}::"Segment" AND d.status = 'UNSORTED' AND c."ownerId" IS NULL`,
    prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM "Deal" d
      JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
      WHERE d.segment = ${segment}::"Segment" AND d."createdAt" >= ${dayStart} AND d.status <> 'SPAM' ${own}`,
    prisma.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n FROM "Deal" d
      JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
      WHERE d.segment = ${segment}::"Segment" AND d.status = 'WON' AND d."closedAt" >= ${dayStart} ${own}`,
  ]);
  return {
    byStage,
    needsReplyCount: needs[0]?.n ?? 0,
    unsortedCount: unsorted[0]?.n ?? 0,
    newToday: created[0]?.n ?? 0,
    wonToday: won[0]?.n ?? 0,
  };
}

/** 7.5.4 «Mijozlar»: xodimga tegishli ochiq murojaatlar (bitta `GROUP BY`). */
export async function openDealsByOwner(
  segment: Segment,
  userIds: string[],
): Promise<Map<string, number>> {
  if (!userIds.length) return new Map();
  const rows = await prisma.$queryRaw<Array<{ ownerId: string; n: number }>>`
    SELECT c."ownerId", COUNT(*)::int AS n FROM "Deal" d
    JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
    WHERE d.segment = ${segment}::"Segment" AND d.status = 'OPEN' AND c."ownerId" = ANY(${userIds}::uuid[])
    GROUP BY 1`;
  return new Map(rows.map((r) => [r.ownerId, r.n]));
}
