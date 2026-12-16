import { createHash } from 'node:crypto';
import type { AnalyticsQuery, Segment } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { addDays, localDate } from '../../lib/time.js';
import { getCurrentRate } from '../sales/fx.service.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { getBasicUsers } from '../users/users.service.js';
import { buildAdvice } from './advice.js';
import { getState, STATE } from './rollup.js';
import { listStagesMeta, liveUnsortedCount } from './sources/deals.js';

/** `GET /api/v1/analytics` (7.3). Hamma raqam agregat jadvallardan (7.4), javob keshlanadi. */

const D = (v: string | number | null | undefined) => new Prisma.Decimal(v ?? 0);
const money = (d: Prisma.Decimal) => d.toFixed(2);
export const pct = (n: number, d: number): number | null =>
  d > 0 ? Math.round((n / d) * 10000) / 100 : null;

export const CACHE_TTL_SEC = 600;

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
function isRealDate(s: string): boolean {
  const m = YMD.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return (
    d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!
  );
}

/** 7.3.1: davr. `from`/`to` ikkalasi berilsa `preset` e'tiborga olinmaydi. */
export function resolvePeriod(
  q: Pick<AnalyticsQuery, 'preset' | 'from' | 'to'>,
  tz: string,
  now = new Date(),
): { from: string; to: string; preset: string | null } {
  if (q.from !== undefined || q.to !== undefined) {
    if (!q.from || !q.to || !isRealDate(q.from) || !isRealDate(q.to) || q.from > q.to) {
      throw new AppError('ANALYTICS_RANGE_INVALID');
    }
    return { from: q.from, to: q.to, preset: null };
  }
  const today = localDate(now, tz);
  if (q.preset === 'today') return { from: today, to: today, preset: 'today' };
  if (q.preset === '7d') return { from: addDays(today, -6), to: today, preset: '7d' };
  const first = `${today.slice(0, 7)}-01`;
  const [y, m] = first.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    from: first,
    to: `${today.slice(0, 7)}-${String(last).padStart(2, '0')}`,
    preset: 'month',
  };
}

const inflight = new Map<string, Promise<string>>();

export async function getAnalytics(actor: Actor, q: AnalyticsQuery): Promise<unknown> {
  const tz = await getCompanyTimezone();
  const period = resolvePeriod(q, tz);
  const segment = actor.segment;
  const ver = (await redis.get(`an:ver:${segment}`)) ?? '0';
  // Natijaga ta'sir qiluvchi sozlamalar ham kalitda: guruh, maslahat yoki baho chegarasi
  // o'zgarsa eski javob 10 daqiqa qaytmaydi (sozlamalar jarayon ichida keshlangan, arzon).
  const cfg = await Promise.all([
    getSetting('analytics.sourceGroups'),
    getSetting('analytics.advice'),
    getSetting('analytics.firstResponse'),
  ]);
  const hash = createHash('sha1')
    .update(JSON.stringify({ ...period, userId: q.userId ?? null, tz, cfg }))
    .digest('hex');
  const key = `an:${segment}:${ver}:${hash}`;
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit) as unknown;
  let p = inflight.get(key);
  if (!p) {
    p = computeAnalytics(segment, period, q.userId ?? null, tz)
      .then(async (r) => {
        const s = JSON.stringify(r);
        await redis.set(key, s, 'EX', CACHE_TTL_SEC);
        return s;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return JSON.parse(await p) as unknown;
}

interface DealAggRow {
  bucket: string;
  ownerKey: string;
  sourceKey: string;
  reasonKey: string;
  n: number;
}
interface OrderAggRow {
  sellerKey: string;
  sourceKey: string;
  orders: number;
  total: string;
  shortfall: string;
}

type EmployeeRow = {
  kind: 'USER' | 'NO_OWNER' | 'NO_SELLER';
  userId: string | null;
  name: string | null;
  deals: number;
  won: number;
  conversionPct: number | null;
  firstResponse: { medianSec: number; cases: number; grade: 'GOOD' | 'NORMAL' | 'BAD' } | null;
  orders: number;
  salesUzs: string;
};

export async function computeAnalytics(
  segment: Segment,
  period: { from: string; to: string; preset: string | null },
  userId: string | null,
  tz: string,
) {
  const { from, to } = period;
  const owner = userId ? Prisma.sql`AND "ownerKey" = ${userId}` : Prisma.empty;
  const seller = userId ? Prisma.sql`AND "sellerKey" = ${userId}` : Prisma.empty;
  const F = Prisma.sql`segment = ${segment}::"Segment" AND day BETWEEN ${from}::date AND ${to}::date`;
  const [dealRows, orderRows, payRows, frRows, stages, unsortedNow, rate, asOf] = await Promise.all(
    [
      prisma.$queryRaw<DealAggRow[]>`
      SELECT bucket, "ownerKey", "sourceKey", "reasonKey", SUM(deals)::int AS n
      FROM "AnDealDay" WHERE ${F} ${owner} GROUP BY 1, 2, 3, 4`,
      prisma.$queryRaw<OrderAggRow[]>`
      SELECT "sellerKey", "sourceKey", SUM(orders)::int AS orders, SUM("totalUzs")::text AS total,
        SUM("shortfallUzs")::text AS shortfall
      FROM "AnOrderDay" WHERE ${F} ${seller} GROUP BY 1, 2`,
      prisma.$queryRaw<Array<{ methodCode: string; firmName: string; amount: string }>>`
      SELECT "methodCode", "firmName", SUM("amountUzs")::text AS amount
      FROM "AnPaymentDay" WHERE ${F} ${seller} GROUP BY 1, 2 ORDER BY SUM("amountUzs") DESC, 1, 2`,
      prisma.$queryRaw<Array<{ responderId: string; cases: number; median: number }>>`
      SELECT "responderId", COUNT(*)::int AS cases,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds)::float8 AS median
      FROM "AnFirstResponse"
      WHERE segment = ${segment}::"Segment" AND "createdDay" BETWEEN ${from}::date AND ${to}::date
        AND "responderId" IS NOT NULL AND seconds IS NOT NULL
        ${userId ? Prisma.sql`AND "responderId" = ${userId}::uuid` : Prisma.empty}
      GROUP BY 1`,
      listStagesMeta(segment),
      // Xodim filtri maslahatga ham qo'llanadi: «Yangi kelganlar» mas'ulsiz, filtrda 0.
      userId ? Promise.resolve(0) : liveUnsortedCount(segment),
      getCurrentRate(),
      getState<string>(STATE.flushedAt),
    ],
  );
  const [adviceCfg, frCfg, groups] = await Promise.all([
    getSetting('analytics.advice'),
    getSetting('analytics.firstResponse'),
    getSetting('analytics.sourceGroups'),
  ]);

  // --- 4 asosiy ko'rsatkich (7.3.3) ---
  let deals = 0;
  let won = 0;
  let spam = 0;
  for (const r of dealRows) {
    if (r.bucket === 'SPAM') spam += r.n;
    else deals += r.n;
    if (r.bucket === 'WON') won += r.n;
  }
  let orders = 0;
  let sales = D(0);
  let shortfall = D(0);
  for (const r of orderRows) {
    orders += r.orders;
    sales = sales.plus(D(r.total));
    shortfall = shortfall.plus(D(r.shortfall));
  }
  const kpi = {
    deals,
    won,
    conversionPct: pct(won, deals),
    spam,
    salesUzs: money(sales),
    orders,
    avgCheckUzs: orders > 0 ? money(sales.div(orders)) : null,
  };

  // --- Voronka (7.3.4) ---
  const byBucket = new Map<string, number>();
  for (const r of dealRows) {
    if (r.bucket === 'SPAM') continue;
    byBucket.set(r.bucket, (byBucket.get(r.bucket) ?? 0) + r.n);
  }
  const stageIds = new Set(stages.map((s) => s.id));
  const funnel: Array<{
    key: string;
    kind: 'UNSORTED' | 'STAGE' | 'WON' | 'LOST';
    stageId: string | null;
    count: number;
    sharePct: number | null;
    nameUz?: string | null;
    nameRu?: string | null;
    color?: string | null;
    role?: string | null;
    isDeleted?: boolean;
  }> = [];
  const push = (key: string, kind: 'UNSORTED' | 'WON' | 'LOST') => {
    const count = byBucket.get(key) ?? 0;
    funnel.push({ key, kind, stageId: null, count, sharePct: pct(count, deals) });
  };
  push('UNSORTED', 'UNSORTED');
  for (const s of stages) {
    const count = byBucket.get(s.id) ?? 0;
    if (s.isDeleted && count === 0) continue;
    funnel.push({
      key: s.id,
      kind: 'STAGE',
      stageId: s.id,
      count,
      sharePct: pct(count, deals),
      nameUz: s.nameUz,
      nameRu: s.nameRu,
      color: s.color,
      role: s.role,
      isDeleted: s.isDeleted,
    });
  }
  // Ro'yxatda yo'q bosqich (boshqa segmentga ko'chgan va h.k.) — sanog'i yo'qolmaydi.
  for (const [bucket, count] of byBucket) {
    if (['UNSORTED', 'WON', 'LOST'].includes(bucket) || stageIds.has(bucket)) continue;
    funnel.push({
      key: bucket,
      kind: 'STAGE',
      stageId: bucket,
      count,
      sharePct: pct(count, deals),
      nameUz: null,
      nameRu: null,
      color: null,
      role: null,
      isDeleted: true,
    });
  }
  push('WON', 'WON');
  push('LOST', 'LOST');

  // --- Manbalar (7.3.5) ---
  const raw = new Map<string, { deals: number; won: number; sales: Prisma.Decimal }>();
  const rawOf = (k: string) => {
    let v = raw.get(k);
    if (!v) raw.set(k, (v = { deals: 0, won: 0, sales: D(0) }));
    return v;
  };
  for (const r of dealRows) {
    if (r.bucket === 'SPAM') continue;
    const v = rawOf(r.sourceKey);
    v.deals += r.n;
    if (r.bucket === 'WON') v.won += r.n;
  }
  for (const r of orderRows) rawOf(r.sourceKey).sales = rawOf(r.sourceKey).sales.plus(D(r.total));
  const groupOf = new Map<string, (typeof groups)[number]>();
  for (const g of groups) for (const m of g.match) if (!groupOf.has(m)) groupOf.set(m, g);
  const srcRows = new Map<
    string,
    {
      key: string;
      isGroup: boolean;
      name: string | null;
      nameUz: string | null;
      nameRu: string | null;
      deals: number;
      won: number;
      sales: Prisma.Decimal;
    }
  >();
  for (const [k, v] of raw) {
    const g = groupOf.get(k);
    const id = g ? `g:${g.key}` : `r:${k}`;
    let row = srcRows.get(id);
    if (!row) {
      row = g
        ? {
            key: g.key,
            isGroup: true,
            name: null,
            nameUz: g.nameUz,
            nameRu: g.nameRu,
            deals: 0,
            won: 0,
            sales: D(0),
          }
        : {
            key: k,
            isGroup: false,
            name: k,
            nameUz: null,
            nameRu: null,
            deals: 0,
            won: 0,
            sales: D(0),
          };
      srcRows.set(id, row);
    }
    row.deals += v.deals;
    row.won += v.won;
    row.sales = row.sales.plus(v.sales);
  }
  const sources = [...srcRows.values()]
    .filter((r) => r.deals > 0 || !r.sales.isZero())
    .sort((a, b) => b.deals - a.deals || b.sales.comparedTo(a.sales) || a.key.localeCompare(b.key))
    .map(({ sales: s, ...r }) => ({
      ...r,
      conversionPct: pct(r.won, r.deals),
      salesUzs: money(s),
    }));

  // --- Xodimlar (7.3.6) ---
  const emp = new Map<string, EmployeeRow>();
  const empOf = (k: string, kind: EmployeeRow['kind']) => {
    let e = emp.get(k);
    if (!e) {
      e = {
        kind,
        userId: kind === 'USER' ? k.slice(2) : null,
        name: null,
        deals: 0,
        won: 0,
        conversionPct: null,
        firstResponse: null,
        orders: 0,
        salesUzs: '0.00',
      };
      emp.set(k, e);
    }
    return e;
  };
  const empSales = new Map<string, Prisma.Decimal>();
  for (const r of dealRows) {
    if (r.bucket === 'SPAM') continue;
    const e =
      r.ownerKey === 'NONE' ? empOf('NO_OWNER', 'NO_OWNER') : empOf(`u:${r.ownerKey}`, 'USER');
    e.deals += r.n;
    if (r.bucket === 'WON') e.won += r.n;
  }
  for (const r of orderRows) {
    const k = r.sellerKey === 'NONE' ? 'NO_SELLER' : `u:${r.sellerKey}`;
    const e = empOf(k, k === 'NO_SELLER' ? 'NO_SELLER' : 'USER');
    e.orders += r.orders;
    empSales.set(k, (empSales.get(k) ?? D(0)).plus(D(r.total)));
  }
  for (const r of frRows) {
    const e = empOf(`u:${r.responderId}`, 'USER');
    const medianSec = Math.round(r.median);
    e.firstResponse = {
      medianSec,
      cases: r.cases,
      grade:
        medianSec <= frCfg.goodMinutes * 60
          ? 'GOOD'
          : medianSec > frCfg.badMinutes * 60
            ? 'BAD'
            : 'NORMAL',
    };
  }
  const users = new Map(
    (await getBasicUsers([...emp.values()].flatMap((e) => (e.userId ? [e.userId] : [])))).map(
      (u) => [u.id, u.name],
    ),
  );
  const employees = [...emp.entries()]
    .map(([k, e]) => {
      const s = empSales.get(k) ?? D(0);
      return {
        ...e,
        name: e.userId ? (users.get(e.userId) ?? null) : null,
        conversionPct: pct(e.won, e.deals),
        salesUzs: money(s),
        _sales: s,
      };
    })
    .sort(
      (a, b) =>
        Number(a.kind !== 'USER') - Number(b.kind !== 'USER') ||
        b.deals - a.deals ||
        b._sales.comparedTo(a._sales) ||
        (a.name ?? '').localeCompare(b.name ?? ''),
    )
    .map(({ _sales, ...e }) => e);

  // --- To'lov usullari (7.3.7) ---
  const payments = {
    items: payRows.map((r) => ({
      methodCode: r.methodCode,
      firmName: r.firmName || null,
      amountUzs: money(D(r.amount)),
    })),
    shortfallUzs: money(shortfall),
    shortfallKind: segment === 'WHOLESALE' ? ('DEBT' as const) : ('DISCOUNT' as const),
    usdRate: rate.rate.toFixed(4),
  };

  // --- Nega olmadi (7.3.8) ---
  const lost = new Map<string, number>();
  let lostTotal = 0;
  for (const r of dealRows) {
    if (r.bucket !== 'LOST') continue;
    lost.set(r.reasonKey, (lost.get(r.reasonKey) ?? 0) + r.n);
    lostTotal += r.n;
  }
  const lostReasons = [...lost.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([code, count]) => ({ code, count, sharePct: pct(count, lostTotal) }));

  const advice = buildAdvice({
    totalDeals: deals,
    funnel,
    sources,
    employees,
    lostReasons,
    unsortedNow,
    settings: adviceCfg,
  });

  return {
    period: { from, to, preset: period.preset, timezone: tz },
    asOf,
    kpi,
    advice,
    funnel,
    sources,
    employees,
    payments,
    lostReasons,
  };
}
