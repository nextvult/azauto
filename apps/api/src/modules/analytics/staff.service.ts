import { SEGMENTS, type Segment } from '@azauto/shared';
import { Prisma, prisma, type Tx } from '../../lib/prisma.js';
import { registerReportSection } from '../../lib/registries.js';
import { addDays, localDate } from '../../lib/time.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { getBasicUsers, listSegmentStaff, type UserBasic } from '../users/users.service.js';
import { dayBounds } from './rollup.js';
import { callStatsByUser, EMPTY_CALLS, talkedCallsDaily } from './sources/calls.js';
import { repliedClientsDaily, replyStatsByUser } from './sources/messages.js';
import { taskSource } from './sources/tasks.js';

/**
 * 7.21 (S.3.8): boshqa modullarga (9 — murabbiy, 6 — hisobot bo'limlari) beriladigan o'qish
 * servislari. Hisob rollup va `sources/*.ts` dan. `opts.tx` shartnoma bo'yicha qabul qilinadi
 * (o'qish izchilligi), hozircha ishlatilmaydi: so'rovlar faqat o'qiydi.
 */

type Opts = { tx?: Tx };
const D = (v: string | null | undefined) => new Prisma.Decimal(v ?? 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

async function salesByUser(
  userIds: string[],
  from: string,
  to: string,
): Promise<Map<string, { count: number; sum: Prisma.Decimal }>> {
  if (!userIds.length) return new Map();
  const rows = await prisma.$queryRaw<Array<{ sellerKey: string; n: number; sum: string }>>`
    SELECT "sellerKey", SUM(orders)::int AS n, SUM("totalUzs")::text AS sum FROM "AnOrderDay"
    WHERE day BETWEEN ${from}::date AND ${to}::date AND "sellerKey" = ANY(${userIds}::text[])
    GROUP BY 1`;
  return new Map(rows.map((r) => [r.sellerKey, { count: r.n, sum: D(r.sum) }]));
}

export interface StaffDailyMetrics {
  messages: number;
  repliedClients: number;
  salesCount: number;
  salesSumUzs: string;
  overdueTasks: number;
  callsOut: number;
  callsIn: number;
  callsNotReached: number;
  talkSec: number;
}

/** `getStaffDailyMetrics({ userIds, date })` — `date` mahalliy `YYYY-MM-DD`. */
export async function getStaffDailyMetrics(
  i: { userIds: string[]; date: string },
  _opts: Opts = {},
): Promise<Record<string, StaffDailyMetrics>> {
  const ids = [...new Set(i.userIds)];
  if (!ids.length) return {};
  const tz = await getCompanyTimezone();
  const { from, to } = dayBounds(i.date, tz);
  const [replies, calls, sales, ...overdue] = await Promise.all([
    replyStatsByUser(ids, from, to),
    callStatsByUser(ids, from, to),
    salesByUser(ids, i.date, i.date),
    ...SEGMENTS.map((s) => taskSource.overdueByOwner(s, ids)),
  ]);
  const out: Record<string, StaffDailyMetrics> = {};
  for (const id of ids) {
    const r = replies.get(id);
    const c = calls.get(id) ?? EMPTY_CALLS;
    const s = sales.get(id);
    out[id] = {
      messages: r?.messages ?? 0,
      repliedClients: r?.repliedClients ?? 0,
      salesCount: s?.count ?? 0,
      salesSumUzs: (s?.sum ?? D('0')).toFixed(2),
      overdueTasks: overdue.reduce((a, o) => a + (o[id] ?? 0), 0),
      callsOut: c.callsOut,
      callsIn: c.callsIn,
      callsNotReached: c.callsNotReached,
      talkSec: c.talkSec,
    };
  }
  return out;
}

/**
 * `getTeamDailyAverages({ segment, date })`: segment xodimlarining (o'sha kuni kamida bitta javob
 * yoki qo'ng'irog'i bo'lganlar) o'rtachasi. `calls` — chiquvchi va gaplashilgan kiruvchi.
 */
export async function getTeamDailyAverages(
  i: { segment: Segment; date: string },
  _opts: Opts = {},
): Promise<{ messages: number; calls: number; repliedClients: number }> {
  const staff = await listSegmentStaff(i.segment);
  const m = await getStaffDailyMetrics({ userIds: staff.map((u) => u.id), date: i.date });
  const active = Object.values(m).filter((x) => x.messages > 0 || x.callsOut + x.callsIn > 0);
  if (!active.length) return { messages: 0, calls: 0, repliedClients: 0 };
  const avg = (f: (x: StaffDailyMetrics) => number) =>
    round2(active.reduce((a, x) => a + f(x), 0) / active.length);
  return {
    messages: avg((x) => x.messages),
    calls: avg((x) => x.callsOut + x.callsIn),
    repliedClients: avg((x) => x.repliedClients),
  };
}

/** `getSalesToday({ segment? })`: bugungi buyurtmalar (`AnOrderDay`, ~60 s kechikish bilan). */
export async function getSalesToday(
  i: { segment?: Segment } = {},
  _opts: Opts = {},
): Promise<{
  count: number;
  sumUzs: string;
  bySeller: Array<{ sellerId: string | null; count: number; sumUzs: string }>;
}> {
  const today = localDate(new Date(), await getCompanyTimezone());
  const seg = i.segment ? Prisma.sql`AND segment = ${i.segment}::"Segment"` : Prisma.empty;
  const rows = await prisma.$queryRaw<Array<{ sellerKey: string; n: number; sum: string }>>`
    SELECT "sellerKey", SUM(orders)::int AS n, SUM("totalUzs")::text AS sum FROM "AnOrderDay"
    WHERE day = ${today}::date ${seg} GROUP BY 1 ORDER BY SUM("totalUzs") DESC`;
  let count = 0;
  let sum = D('0');
  for (const r of rows) {
    count += r.n;
    sum = sum.plus(D(r.sum));
  }
  return {
    count,
    sumUzs: sum.toFixed(2),
    bySeller: rows.map((r) => ({
      sellerId: r.sellerKey === 'NONE' ? null : r.sellerKey,
      count: r.n,
      sumUzs: D(r.sum).toFixed(2),
    })),
  };
}

export interface StaffPlan {
  repliesTarget: number;
  callsTarget: number;
  avgReplies: number;
  avgCalls: number;
}

/**
 * `getStaffPlan({ userIds, date })` (7.21, `analytics.dailyPlan`): oxirgi `workdayWindowDays`
 * kundagi (bugunsiz) ish kunlari — javob + qo'ng'iroq ≥ `workdayMinActions` — dan oxirgi
 * `lookbackWorkdays` tasining o'rtachasi; maqsad = max(min, ⌈o'rtacha × multiplier⌉).
 */
export async function getStaffPlan(
  i: { userIds: string[]; date: string },
  _opts: Opts = {},
): Promise<Record<string, StaffPlan>> {
  const ids = [...new Set(i.userIds)];
  if (!ids.length) return {};
  const cfg = await getSetting('analytics.dailyPlan');
  const tz = await getCompanyTimezone();
  const first = addDays(i.date, -cfg.workdayWindowDays);
  const from = dayBounds(first, tz).from;
  const to = dayBounds(i.date, tz).from;
  const [replies, calls] = await Promise.all([
    repliedClientsDaily(ids, from, to, tz),
    talkedCallsDaily(ids, from, to, tz),
  ]);
  const byUser = new Map<string, Map<string, { r: number; c: number }>>();
  const cell = (u: string, d: string) => {
    let m = byUser.get(u);
    if (!m) byUser.set(u, (m = new Map<string, { r: number; c: number }>()));
    let v = m.get(d);
    if (!v) m.set(d, (v = { r: 0, c: 0 }));
    return v;
  };
  for (const x of replies) cell(x.userId, x.day).r += x.n;
  for (const x of calls) cell(x.userId, x.day).c += x.n;
  const target = (min: number, avg: number) =>
    Math.max(min, Math.ceil(Number((avg * cfg.multiplier).toFixed(6))));
  const out: Record<string, StaffPlan> = {};
  for (const id of ids) {
    const days = [...(byUser.get(id) ?? new Map<string, { r: number; c: number }>()).entries()]
      .filter(([, v]) => v.r + v.c >= cfg.workdayMinActions)
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, cfg.lookbackWorkdays);
    const avgReplies = days.length
      ? round2(days.reduce((a, [, v]) => a + v.r, 0) / days.length)
      : 0;
    const avgCalls = days.length ? round2(days.reduce((a, [, v]) => a + v.c, 0) / days.length) : 0;
    out[id] = {
      repliesTarget: target(cfg.minReplies, avgReplies),
      callsTarget: target(cfg.minCalls, avgCalls),
      avgReplies,
      avgCalls,
    };
  }
  return out;
}

// --- 6-modul hisobot bo'limlari (S.2.11, S.3.8) ---

async function staffOf(segment?: Segment): Promise<UserBasic[]> {
  const lists = await Promise.all(
    (segment ? [segment] : [...SEGMENTS]).map((s) => listSegmentStaff(s)),
  );
  return lists.flat().sort((a, b) => a.name.localeCompare(b.name));
}

/** `daily_summary.employees` (javob qismi): javoblar soni, o'rtacha javob vaqti, 15+ daqiqalilar. */
export async function dailyEmployeesSection(ctx: { date: string; segment?: Segment }) {
  const staff = await staffOf(ctx.segment);
  const ids = staff.map((u) => u.id);
  if (!ids.length) return { items: [] };
  const tz = await getCompanyTimezone();
  const { from, to } = dayBounds(ctx.date, tz);
  const [replies, fr] = await Promise.all([
    replyStatsByUser(ids, from, to, ctx.segment),
    prisma.$queryRaw<Array<{ responderId: string; avg: number; slow: number; cases: number }>>`
      SELECT "responderId", avg(seconds)::float8 AS avg, count(*)::int AS cases,
        (count(*) FILTER (WHERE seconds >= 900))::int AS slow
      FROM "AnFirstResponse"
      WHERE "createdDay" BETWEEN ${addDays(ctx.date, -31)}::date AND ${ctx.date}::date
        AND "respondedAt" >= ${from} AND "respondedAt" < ${to} AND seconds IS NOT NULL
        AND "responderId" = ANY(${ids}::uuid[])
      GROUP BY 1`,
  ]);
  const frMap = new Map(fr.map((r) => [r.responderId, r]));
  return {
    items: staff.map((u) => {
      const r = replies.get(u.id);
      const f = frMap.get(u.id);
      return {
        userId: u.id,
        name: u.name,
        messages: r?.messages ?? 0,
        repliedClients: r?.repliedClients ?? 0,
        avgResponseSec: f ? Math.round(f.avg) : null,
        firstResponses: f?.cases ?? 0,
        slow15Count: f?.slow ?? 0,
      };
    }),
  };
}

/** `morning_plan.plan`: xodimning bugungi rejasi. */
export async function morningPlanSection(ctx: { date: string; userId?: string }) {
  if (!ctx.userId) return null;
  return (await getStaffPlan({ userIds: [ctx.userId], date: ctx.date }))[ctx.userId] ?? null;
}

const change = (cur: number, prev: number) =>
  prev > 0 ? round2(((cur - prev) / prev) * 100) : null;

/** `morning_plan.weekCompare`: faqat dushanba — o'tgan hafta va undan oldingi hafta. */
export async function weekCompareSection(ctx: {
  date: string;
  userId?: string;
  segment?: Segment;
}) {
  if (new Date(`${ctx.date}T12:00:00Z`).getUTCDay() !== 1) return null;
  const tz = await getCompanyTimezone();
  const ids = ctx.userId ? [ctx.userId] : (await staffOf(ctx.segment)).map((u) => u.id);
  if (!ids.length) return null;
  const week = async (start: string) => {
    const end = addDays(start, 6);
    const from = dayBounds(start, tz).from;
    const to = dayBounds(end, tz).to;
    const [r, c, s] = await Promise.all([
      repliedClientsDaily(ids, from, to, tz),
      talkedCallsDaily(ids, from, to, tz),
      salesByUser(ids, start, end),
    ]);
    let salesCount = 0;
    let salesSum = D('0');
    for (const v of s.values()) {
      salesCount += v.count;
      salesSum = salesSum.plus(v.sum);
    }
    return {
      from: start,
      to: end,
      repliedClients: r.reduce((a, x) => a + x.n, 0),
      calls: c.reduce((a, x) => a + x.n, 0),
      salesCount,
      salesSumUzs: salesSum.toFixed(2),
    };
  };
  const last = await week(addDays(ctx.date, -7));
  const prev = await week(addDays(ctx.date, -14));
  return {
    lastWeek: last,
    prevWeek: prev,
    changePct: {
      repliedClients: change(last.repliedClients, prev.repliedClients),
      calls: change(last.calls, prev.calls),
      salesCount: change(last.salesCount, prev.salesCount),
      salesSumUzs: change(Number(last.salesSumUzs), Number(prev.salesSumUzs)),
    },
  };
}

let sectionsRegistered = false;
export function registerAnalyticsReportSections(): void {
  if (sectionsRegistered) return;
  sectionsRegistered = true;
  registerReportSection('daily_summary', 'employees', dailyEmployeesSection);
  registerReportSection('morning_plan', 'plan', morningPlanSection);
  registerReportSection('morning_plan', 'weekCompare', weekCompareSection);
}

/** Xodim nomlari (hisobotlar uchun). */
export async function namesOf(ids: string[]): Promise<Map<string, string>> {
  return new Map((await getBasicUsers(ids)).map((u) => [u.id, u.name]));
}
