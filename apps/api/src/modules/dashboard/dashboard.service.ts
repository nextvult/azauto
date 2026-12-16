import type { Segment } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { staff, type TodayAttendance } from '../../lib/staff.js';
import { localDate } from '../../lib/time.js';
import { dayBounds } from '../analytics/rollup.js';
import { callStatsByUser } from '../analytics/sources/calls.js';
import { dealsBlock, openDealsByOwner } from '../analytics/sources/deals.js';
import { replyStatsByUser } from '../analytics/sources/messages.js';
import { taskSource } from '../analytics/sources/tasks.js';
import { getSummary } from '../monitor/monitor.service.js';
import { getCompanyTimezone } from '../settings/settings.service.js';
import { listSegmentStaff } from '../users/users.service.js';

/** Ish stoli (7.5). Bloklar `Promise.allSettled` bilan: biri xato bersa qolgani qaytadi. */

export const DASH_TTL_SEC = 20;

export const ADMIN_LINKS = ['CONVERSATION_ANALYSIS', 'RECEIPT_SEARCH', 'SYSTEM_STATUS'] as const;

async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit) as T;
  const v = await fn();
  await redis.set(key, JSON.stringify(v), 'EX', DASH_TTL_SEC);
  return v;
}

function errorOf(reason: unknown): { error: { code: string } } {
  logger.error({ err: reason }, 'dashboard bloki xato');
  return { error: { code: reason instanceof AppError ? reason.code : 'INTERNAL' } };
}

async function ordersToday(segment: Segment, sellerId: string | null, today: string) {
  const seller = sellerId ? Prisma.sql`AND "sellerKey" = ${sellerId}` : Prisma.empty;
  const [r] = await prisma.$queryRaw<Array<{ n: number; sum: string | null }>>`
    SELECT COALESCE(SUM(orders), 0)::int AS n, COALESCE(SUM("totalUzs"), 0)::text AS sum
    FROM "AnOrderDay" WHERE segment = ${segment}::"Segment" AND day = ${today}::date ${seller}`;
  return { count: r?.n ?? 0, sumUzs: new Prisma.Decimal(r?.sum ?? 0).toFixed(2) };
}

export async function getDashboard(actor: Actor) {
  const isAdmin = actor.permissions.has('dashboard.team');
  const key = `dash:${actor.segment}:${isAdmin ? 'admin' : actor.userId}`;
  return cached(key, async () => {
    const tz = await getCompanyTimezone();
    const now = new Date();
    const today = localDate(now, tz);
    const { from: dayStart } = dayBounds(today, tz);
    const own = isAdmin ? null : actor.userId;
    const blocks: Record<string, Promise<unknown>> = {
      tasks: taskSource.counts(actor, actor.segment),
      deals: dealsBlock(actor.segment, own, dayStart),
      orders: ordersToday(actor.segment, own, today),
    };
    if (actor.permissions.has('monitor.read')) blocks.system = getSummary();
    if (isAdmin) blocks.links = Promise.resolve([...ADMIN_LINKS]);
    const names = Object.keys(blocks);
    const settled = await Promise.allSettled(Object.values(blocks));
    const out: Record<string, unknown> = { view: isAdmin ? 'ADMIN' : 'OWN', date: today };
    settled.forEach((r, i) => {
      out[names[i]!] = r.status === 'fulfilled' ? r.value : errorOf(r.reason);
    });
    return out;
  });
}

/**
 * 7.5.4 «Jamoa holati»: segment xodimlari (operator / optom menejer). Har ustun xodimlar ro'yxati
 * bo'yicha bitta guruhlangan so'rov (N+1 yo'q): so'rovlar soni xodimlar soniga bog'liq emas.
 */
export async function getTeam(actor: Actor) {
  const segment = actor.segment;
  return cached(`dash:team:${segment}`, async () => {
    const tz = await getCompanyTimezone();
    const today = localDate(new Date(), tz);
    const { from, to } = dayBounds(today, tz);
    const users = (await listSegmentStaff(segment)).sort((a, b) => a.name.localeCompare(b.name));
    const ids = users.map((u) => u.id);
    if (!ids.length) return { date: today, items: [] };
    const [attendance, replies, calls, open, overdue, sales] = await Promise.all([
      staff.getTodayAttendance(ids, today).catch(() => new Map<string, TodayAttendance>()),
      replyStatsByUser(ids, from, to, segment),
      callStatsByUser(ids, from, to),
      openDealsByOwner(segment, ids),
      taskSource.overdueByOwner(segment, ids),
      prisma.$queryRaw<Array<{ sellerKey: string; n: number; sum: string }>>`
        SELECT "sellerKey", SUM(orders)::int AS n, SUM("totalUzs")::text AS sum FROM "AnOrderDay"
        WHERE segment = ${segment}::"Segment" AND day = ${today}::date AND "sellerKey" = ANY(${ids}::text[])
        GROUP BY 1`,
    ]);
    const salesMap = new Map(sales.map((s) => [s.sellerKey, s]));
    return {
      date: today,
      items: users.map((u) => {
        const a = attendance.get(u.id) ?? null;
        const s = salesMap.get(u.id);
        return {
          userId: u.id,
          name: u.name,
          role: u.role,
          attendance: a,
          replies: replies.get(u.id)?.repliedClients ?? 0,
          calls: calls.get(u.id)?.talked ?? 0,
          openDeals: open.get(u.id) ?? 0,
          overdueTasks: overdue[u.id] ?? 0,
          salesCount: s?.n ?? 0,
          salesSumUzs: new Prisma.Decimal(s?.sum ?? 0).toFixed(2),
        };
      }),
    };
  });
}
