import type { Segment } from '@azauto/shared';
import { Prisma, prisma } from '../../../lib/prisma.js';
import { callTalkSecSql } from './calls.js';

/**
 * 2-modul jadvali (`Message`) — faqat o'qish (7.2.3, S.1.2). Ichki izoh `direction = 'INTERNAL'`,
 * xodim qo'lda yozgani `direction = 'OUT' AND authorType = 'USER'` (AI, avtoxabar sanalmaydi).
 */

/** 7.4.5: oxirgi `days` kunda yaratilgan, xabari kelgan mijozlarning javobsiz murojaatlari. */
export async function dealsWithNewMessages(since: Date, days: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT d.id FROM (
      SELECT DISTINCT m."clientId" FROM "Message" m
      WHERE m."createdAt" > ${since}
        AND (m.direction = 'IN' OR (m.direction = 'OUT' AND m."authorType" = 'USER') OR m.type = 'CALL')
    ) mc
    JOIN "Deal" d ON d."clientId" = mc."clientId" AND d."createdAt" >= now() - make_interval(days => ${days})
    LEFT JOIN "AnFirstResponse" f ON f."dealId" = d.id
    WHERE f."respondedAt" IS NULL`;
  return rows.map((r) => r.id);
}

/**
 * 7.4.5: birinchi javob faktlari (partiya bilan). `t0` — murojaatdan keyin mijozning birinchi
 * kiruvchi xabari; javob — `t0` dan keyin xodimning birinchi qo'lda yozgani yoki gaplashilgan
 * qo'ng'irog'i. Yopilgan murojaatda `closedAt` dan keyingisi hisobga olinmaydi. Javob topilgan
 * qator o'zgarmaydi (`ON CONFLICT … WHERE respondedAt IS NULL`).
 */
export async function upsertFirstResponses(dealIds: string[], tz: string): Promise<number> {
  if (!dealIds.length) return 0;
  const talk = callTalkSecSql('m');
  return prisma.$executeRaw`
    INSERT INTO "AnFirstResponse" AS f
      ("dealId", segment, "createdDay", "inboundAt", "respondedAt", "responderId", seconds, "checkedAt")
    SELECT d.id, d.segment, (d."createdAt" AT TIME ZONE ${tz})::date, t0.at, r.at, r."userId",
      CASE WHEN r.at IS NOT NULL THEN GREATEST(0, floor(extract(epoch FROM r.at - t0.at)))::int END,
      now()
    FROM "Deal" d
    LEFT JOIN LATERAL (
      SELECT min(m."createdAt") AS at FROM "Message" m
      WHERE m."clientId" = d."clientId" AND m.direction = 'IN' AND m."createdAt" >= d."createdAt"
        AND (d."closedAt" IS NULL OR m."createdAt" < d."closedAt")
    ) t0 ON true
    LEFT JOIN LATERAL (
      SELECT m."createdAt" AS at, m."userId" FROM "Message" m
      WHERE t0.at IS NOT NULL AND m."clientId" = d."clientId" AND m."createdAt" >= t0.at
        AND (d."closedAt" IS NULL OR m."createdAt" < d."closedAt")
        AND m.direction <> 'INTERNAL' AND m."userId" IS NOT NULL
        AND ((m.direction = 'OUT' AND m."authorType" = 'USER' AND m.type <> 'CALL') OR (m.type = 'CALL' AND ${talk} > 0))
      ORDER BY m."createdAt" LIMIT 1
    ) r ON true
    WHERE d.id = ANY(${dealIds}::uuid[])
    ON CONFLICT ("dealId") DO UPDATE SET
      segment = EXCLUDED.segment, "createdDay" = EXCLUDED."createdDay",
      "inboundAt" = EXCLUDED."inboundAt", "respondedAt" = EXCLUDED."respondedAt",
      "responderId" = EXCLUDED."responderId", seconds = EXCLUDED.seconds, "checkedAt" = now()
    WHERE f."respondedAt" IS NULL`;
}

export interface ReplyStats {
  /** Qo'lda yozilgan chiquvchi xabarlar. */
  messages: number;
  /** Javob berilgan turli mijozlar. */
  repliedClients: number;
}

/**
 * 7.5.4 «Javob» va 7.21: xodimlar bo'yicha `[from, to)` dagi qo'lda yozilgan javoblar.
 * `segment` berilsa faqat shu segment mijozlari (o'chirilganlarsiz).
 */
export async function replyStatsByUser(
  userIds: string[],
  from: Date,
  to: Date,
  segment?: Segment,
): Promise<Map<string, ReplyStats>> {
  if (!userIds.length) return new Map();
  const seg = segment
    ? Prisma.sql`JOIN "Client" c ON c.id = m."clientId" AND c.segment = ${segment}::"Segment" AND c."deletedAt" IS NULL`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<Array<ReplyStats & { userId: string }>>`
    SELECT m."userId", count(*)::int AS messages, count(DISTINCT m."clientId")::int AS "repliedClients"
    FROM "Message" m ${seg}
    WHERE m."userId" = ANY(${userIds}::uuid[]) AND m."createdAt" >= ${from} AND m."createdAt" < ${to}
      AND m.direction = 'OUT' AND m."authorType" = 'USER' AND m.type <> 'CALL'
    GROUP BY 1`;
  return new Map(rows.map(({ userId, ...s }) => [userId, s]));
}

/** Kunma-kun javob berilgan mijozlar (reja hisobi, 7.21). */
export async function repliedClientsDaily(
  userIds: string[],
  from: Date,
  to: Date,
  tz: string,
): Promise<Array<{ userId: string; day: string; n: number }>> {
  if (!userIds.length) return [];
  return prisma.$queryRaw<Array<{ userId: string; day: string; n: number }>>`
    SELECT m."userId", ((m."createdAt" AT TIME ZONE ${tz})::date)::text AS day,
      count(DISTINCT m."clientId")::int AS n
    FROM "Message" m
    WHERE m."userId" = ANY(${userIds}::uuid[]) AND m."createdAt" >= ${from} AND m."createdAt" < ${to}
      AND m.direction = 'OUT' AND m."authorType" = 'USER' AND m.type <> 'CALL'
    GROUP BY 1, 2`;
}
