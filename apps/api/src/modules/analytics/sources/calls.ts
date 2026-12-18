import { Prisma, prisma } from '../../../lib/prisma.js';

/**
 * Qo'ng'iroqlar manbasi (7.2.4, `sources/calls.ts`). 9-modul `Call` jadvali hali yo'q, shuning
 * uchun 2-modul chatdagi qo'ng'iroq qatori ishlatiladi: `Message.type = 'CALL'`, xodim
 * `Message.userId`, gaplashilgan soniya `payload.durationSec` (`upsertCallMessage`, 2.16.2).
 * 9-modul ulanganda faqat shu fayl `Call.talkSec` ga o'tkaziladi.
 */

/** Gaplashilgan soniya (`m` — `Message` taxallusi). Qiymat yo'q yoki noto'g'ri bo'lsa 0. */
export function callTalkSecSql(alias = 'm'): Prisma.Sql {
  const a = Prisma.raw(alias);
  return Prisma.sql`(CASE WHEN ${a}.payload->>'durationSec' ~ '^[0-9]{1,9}$' THEN (${a}.payload->>'durationSec')::int ELSE 0 END)`;
}

export interface CallStats {
  callsOut: number;
  callsIn: number;
  callsNotReached: number;
  talkSec: number;
  /** Gaplashilgan (kiruvchi va chiquvchi) qo'ng'iroqlar. */
  talked: number;
}

export const EMPTY_CALLS: CallStats = {
  callsOut: 0,
  callsIn: 0,
  callsNotReached: 0,
  talkSec: 0,
  talked: 0,
};

/** Xodimlar bo'yicha `[from, to)` oralig'idagi qo'ng'iroqlar (bitta `GROUP BY`). */
export async function callStatsByUser(
  userIds: string[],
  from: Date,
  to: Date,
): Promise<Map<string, CallStats>> {
  if (!userIds.length) return new Map();
  const talk = callTalkSecSql('m');
  const rows = await prisma.$queryRaw<Array<CallStats & { userId: string }>>`
    SELECT m."userId",
      (count(*) FILTER (WHERE m.direction = 'OUT'))::int AS "callsOut",
      (count(*) FILTER (WHERE m.direction = 'IN' AND ${talk} > 0))::int AS "callsIn",
      (count(*) FILTER (WHERE m.direction = 'OUT' AND ${talk} = 0))::int AS "callsNotReached",
      COALESCE(sum(${talk}), 0)::int AS "talkSec",
      (count(*) FILTER (WHERE ${talk} > 0))::int AS talked
    FROM "Message" m
    WHERE m."userId" = ANY(${userIds}::uuid[]) AND m."createdAt" >= ${from} AND m."createdAt" < ${to}
      AND m.type = 'CALL'
    GROUP BY 1`;
  return new Map(rows.map(({ userId, ...s }) => [userId, s]));
}

/** Kunma-kun gaplashilgan qo'ng'iroqlar (reja hisobi, 7.21). */
export async function talkedCallsDaily(
  userIds: string[],
  from: Date,
  to: Date,
  tz: string,
): Promise<Array<{ userId: string; day: string; n: number }>> {
  if (!userIds.length) return [];
  return prisma.$queryRaw<Array<{ userId: string; day: string; n: number }>>`
    SELECT m."userId", ((m."createdAt" AT TIME ZONE ${tz})::date)::text AS day, count(*)::int AS n
    FROM "Message" m
    WHERE m."userId" = ANY(${userIds}::uuid[]) AND m."createdAt" >= ${from} AND m."createdAt" < ${to}
      AND m.type = 'CALL' AND ${callTalkSecSql('m')} > 0
    GROUP BY 1, 2`;
}
