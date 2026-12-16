import type { PayrollDetailComponent, Role, Segment } from '@azauto/shared';
import { isTrackedRole } from '@azauto/shared';
import { isUserActor, metaOfAny, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import {
  advisoryLock,
  isUniqueViolation,
  Prisma,
  prisma,
  transaction,
  type Tx,
} from '../../lib/prisma.js';
import { getPayrollSource } from '../../lib/staff.js';
import { writeAudit } from '../audit/audit.service.js';
import { listInboundForPenalty } from '../conversations/state.service.js';
import { D, money, r0, r2, rateOut, sum, ZERO, type Dec } from '../sales/money.js';
import { fx, orders } from '../sales/sales.contract.js';
import { addDays } from '../../lib/time.js';
import { getSetting } from '../settings/settings.service.js';
import { getPenaltyTaskCandidates } from '../tasks/auto.service.js';
import { getBasicUsers } from '../users/users.service.js';
import { computeMonths } from './attendance.service.js';
import {
  assertMonthInRange,
  clock,
  dayClock,
  dayParams,
  dayStart,
  dbDate,
  fromDbDate,
  hasPerm,
  hhmmMs,
  localMinute,
  monthFirstDay,
  monthOf,
  monthRangeUtc,
  nextMonth,
  MINUTE_MS,
  type Clock,
} from './common.js';
import { bumpUser, readCached, writeCached } from './payroll.cache.js';
import {
  loadDayOffs,
  resolveDay,
  scheduleCache,
  versionAt,
  type DayOffMap,
  type Snapshot,
} from './schedule.cache.js';
import { roster } from './schedule.service.js';
import { later, publish } from './staff.events.js';

/** Oylik hisobi (5.12), qo'lda jarima va foyda (5.13), oyni yopish (5.14), kesh (5.15). */

const SALES_ROLES: Role[] = ['OPERATOR', 'WHOLESALE_MANAGER'];
const WORKS_ROLES: Role[] = ['MASTER', 'COURIER'];
const HOUR24_MS = 24 * 3600 * 1000;

export interface PayrollCard {
  userId: string;
  month: string;
  role: Role;
  state: 'LIVE' | 'CLOSED';
  closure: null | { id: string; version: number; closedAt: string; closedBy: string };
  rate: { value: string; source: string };
  components: Record<string, Record<string, unknown>>;
  totalUsd: string;
  totalUzs: string;
  isNegative: boolean;
  computedAt: string;
}

export type PayrollDetails = Record<PayrollDetailComponent, Array<Record<string, unknown>>>;

export interface PayrollComputed {
  card: PayrollCard;
  details: PayrollDetails;
  /** Snapshot uchun qo'shimcha (5.14.2): sozlamalar, qo'lda kiritilganlar, jadval, davomat. */
  extra: Record<string, unknown>;
}

const neg = (x: Dec) => x.negated();

// --- Hisob (5.12) ---

interface ComputeOpts {
  /** Faqat testlar va yopish: «hozir» ni berish. Berilsa kesh ishlatilmaydi. */
  now?: Date;
  bypassCache?: boolean;
}

/**
 * Bir nechta xodim oyligi. Manbalarga har biri **bitta** ommaviy so'rov (5.15.4); keshdagilar
 * qayta hisoblanmaydi.
 */
export async function computeMany(
  userIds: string[],
  month: string,
  opts: ComputeOpts = {},
): Promise<Map<string, PayrollComputed>> {
  const out = new Map<string, PayrollComputed>();
  if (!userIds.length) return out;
  const c = await clock(opts.now);
  const useCache = !opts.now && !opts.bypassCache;
  const current = month === monthOf(c.today);
  const cached = useCache ? await readCached<PayrollComputed>(userIds, month) : null;
  const misses = userIds.filter((id) => !cached?.hits.has(id));
  for (const [id, v] of cached?.hits ?? []) out.set(id, v);
  if (!misses.length) return out;
  const computed = await computeFresh(misses, month, c);
  for (const [id, v] of computed) out.set(id, v);
  if (useCache) {
    await writeCached(
      misses.map((id) => ({ key: cached!.keys.get(id)!, value: computed.get(id)! })),
      current,
    );
  }
  return out;
}

async function computeFresh(
  userIds: string[],
  month: string,
  c: Clock,
): Promise<Map<string, PayrollComputed>> {
  const snap = await scheduleCache.get();
  const roleOf = (id: string) => snap.users.get(id)!.role;
  const salesIds = userIds.filter((id) => SALES_ROLES.includes(roleOf(id)));
  const worksIds = userIds.filter((id) => WORKS_ROLES.includes(roleOf(id)));
  const { from, to } = monthRangeUtc(month, c.tz);
  const [rateInfo, calcStart, profitPercent, brandRates, respCfg, taskCfg, params] =
    await Promise.all([
      fx.getCurrentRate(),
      getSetting('payroll.calcStartDate'),
      getSetting('payroll.profitSharePercent'),
      getSetting('payroll.brandRates'),
      getSetting('payroll.responsePenalty'),
      getSetting('payroll.taskPenalty'),
      dayParams(),
    ]);
  const rate = D(rateInfo.rate);
  // Hisob boshlanishi (5.2.5): javob va vazifa jarimasi undan oldin hisoblanmaydi.
  const calcFrom = calcStart ? dayStart(calcStart, c.tz) : null;
  const penaltyFrom = calcFrom && calcFrom > from ? calcFrom : from;
  const nowCap = c.now < to ? c.now : to;
  const worksSource = getPayrollSource('WORKS');
  const [months, salesRows, inbound, tasks, fines, adjustments, works] = await Promise.all([
    // Davomat hamma kuzatiladigan rol uchun: operatorda kam ishlangan vaqt, hammada esa snapshot'dagi
    // «oylik davomat jamlanmasi» (5.14.2).
    userIds.length ? computeMonths(userIds, month, c) : null,
    salesIds.length ? orders.payrollLines({ sellerIds: salesIds, from, to }) : [],
    salesIds.length && penaltyFrom < nowCap
      ? listInboundForPenalty({ ownerIds: salesIds, from: penaltyFrom, to: nowCap })
      : [],
    salesIds.length && penaltyFrom < to
      ? getPenaltyTaskCandidates({ ownerIds: salesIds, dueFrom: penaltyFrom, dueTo: to })
      : [],
    prisma.payrollFine.findMany({
      where: { userId: { in: userIds }, month: dbDate(monthFirstDay(month)), deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.payrollAdjustment.findMany({
      where: { userId: { in: userIds }, month: dbDate(monthFirstDay(month)) },
    }),
    worksIds.length && worksSource ? worksSource.getMonthWorks({ userIds: worksIds, month }) : null,
  ]);
  // Javob oynasi tekshiruvi uchun xabar kunlarining dam olishlari (jadval keshidan).
  const responseOffs = salesIds.length
    ? await loadDayOffs(snap, salesIds, monthFirstDay(month), monthFirstDay(nextMonth(month)))
    : (new Map() as DayOffMap);
  const percentByBrand = new Map(brandRates.map((b) => [b.brandId, D(b.percent)]));
  const computedAt = new Date().toISOString();
  const out = new Map<string, PayrollComputed>();
  for (const userId of userIds) {
    const role = roleOf(userId);
    const monthEnd = monthFirstDay(nextMonth(month));
    const versions = snap.versions.get(userId) ?? [];
    // Oklad oyga bitta: oyning oxirgi kunidagi (joriy oy uchun bugungi) versiyadan (5.3.2).
    const salaryDay = monthOf(c.today) === month ? c.today : addDays(monthEnd, -1);
    const ver = versionAt(versions, salaryDay) ?? versions[0] ?? null;
    const salaryUzs = D(ver?.salaryUzs ?? 0);
    const salaryUsd = r2(salaryUzs.dividedBy(rate));
    const salaryExact = salaryUzs.dividedBy(rate);
    const components: PayrollCard['components'] = {
      salary: {
        usd: money(salaryUsd),
        uzs: money(salaryUzs),
        configured: salaryUzs.greaterThan(0),
      },
    };
    const details: PayrollDetails = { SALES: [], RESPONSE: [], TASK: [], FINES: [], WORKS: [] };
    const extra: Record<string, unknown> = {};
    const parts: Dec[] = [salaryUsd];

    if (SALES_ROLES.includes(role)) {
      // Sotuvdan ulush (5.12.4): har buyurtma 2 xonagacha.
      const shares: Dec[] = [];
      for (const o of salesRows.filter((r) => r.sellerId === userId)) {
        const total = D(o.totalUzs);
        const ratio = total.greaterThan(0)
          ? Prisma.Decimal.min(1, D(o.acceptedUzs).dividedBy(total))
          : ZERO;
        let acc = ZERO;
        const brands = new Map<
          string,
          { brandId: string | null; brandName: string | null; percent: string }
        >();
        for (const l of o.lines) {
          const pct = l.brandId ? (percentByBrand.get(l.brandId) ?? ZERO) : ZERO;
          if (l.brandId) {
            brands.set(l.brandId, {
              brandId: l.brandId,
              brandName: l.brandName,
              percent: pct.toString(),
            });
          }
          acc = acc.plus(
            D(l.quantity).times(D(l.unitPriceUzs)).times(ratio).times(pct).dividedBy(100),
          );
        }
        const share = r2(acc.dividedBy(rate));
        if (!share.greaterThan(0)) continue;
        shares.push(share);
        details.SALES.push({
          orderId: o.orderId,
          number: o.number,
          createdAt: o.createdAt.toISOString(),
          totalUzs: o.totalUzs,
          paidUzs: o.acceptedUzs,
          paidRatio: ratio.toDecimalPlaces(6).toString(),
          brands: [...brands.values()],
          shareUsd: money(share),
        });
      }
      const salesUsd = sum(shares);
      components.salesShare = { usd: money(salesUsd), orders: shares.length, available: true };

      // Foydadan ulush (5.12.5).
      const adj = adjustments.find((a) => a.userId === userId);
      const profitUsd = D(adj?.profitUsd ?? 0);
      const profitShare = r2(profitUsd.times(D(profitPercent)).dividedBy(100));
      components.profitShare = {
        usd: money(profitShare),
        profitUsd: money(profitUsd),
        percent: profitPercent,
      };

      // Kam ishlangan vaqt (5.12.5).
      const m = months!.byUser.get(userId)!;
      const undertime =
        salaryUzs.greaterThan(0) && m.monthNormMinutes > 0
          ? r2(D(m.payrollUndertimeMinutes).times(salaryExact).dividedBy(m.monthNormMinutes))
          : ZERO;
      components.undertime = {
        usd: money(undertime),
        minutes: m.payrollUndertimeMinutes,
        monthNormMinutes: m.monthNormMinutes,
        uzsPerMinute:
          m.monthNormMinutes > 0 ? money(r2(salaryUzs.dividedBy(m.monthNormMinutes))) : '0.00',
      };

      // Javob kechikishi (5.12.6).
      const thr = respCfg.thresholdMinutes * MINUTE_MS;
      const counted = new Set<string>();
      for (const msg of inbound.filter((x) => x.ownerIdAtReceive === userId)) {
        const t = msg.receivedAt;
        if (t < penaltyFrom || t >= nowCap) continue;
        const { date } = localMinute(t, c.tz);
        const day = resolveDay(snap, userId, date, responseOffs);
        if (!day.employed || day.isDayOff) continue;
        // Smena oynasi mahalliy soat bo'yicha (DST kunida ham to'g'ri).
        const dc = dayClock(date, c.tz);
        const s = dc.toUtc(hhmmMs(day.startTime)).getTime();
        const e =
          dc.toUtc(hhmmMs(day.endTime)).getTime() - respCfg.cutoffBeforeEndMinutes * MINUTE_MS;
        if (t.getTime() < s || t.getTime() >= e) continue;
        const key = `${msg.clientId}|${date}`;
        if (counted.has(key)) continue;
        const reply = msg.firstReplyAt && msg.firstReplyAt <= c.now ? msg.firstReplyAt : null;
        const late = reply
          ? reply.getTime() - t.getTime() > thr
          : c.now.getTime() - t.getTime() > thr;
        if (!late) continue;
        counted.add(key);
        details.RESPONSE.push({
          messageId: msg.messageId,
          clientId: msg.clientId,
          clientName: msg.clientName,
          receivedAt: t.toISOString(),
          firstReplyAt: reply?.toISOString() ?? null,
          replyMinutes: reply ? Math.floor((reply.getTime() - t.getTime()) / MINUTE_MS) : null,
          noReply: !reply,
        });
      }
      const respUsd = r2(D(respCfg.amountUsd).times(details.RESPONSE.length));
      components.responsePenalty = {
        usd: money(respUsd),
        cases: details.RESPONSE.length,
        rateUsd: money(respCfg.amountUsd),
        available: true,
      };

      // Vazifa kechikishi (5.12.7).
      const perDay = D(taskCfg.perDayUsd);
      const maxPer = D(taskCfg.maxPerTaskUsd);
      const taskAmounts: Dec[] = [];
      for (const tk of tasks.filter((x) => x.ownerId === userId)) {
        const end = tk.status === 'DONE' ? tk.completedAt! : c.now;
        const days = Math.floor((end.getTime() - tk.dueAt.getTime()) / HOUR24_MS);
        if (days < 1) continue;
        const amount = r2(Prisma.Decimal.min(maxPer, perDay.times(days)));
        if (!amount.greaterThan(0)) continue;
        taskAmounts.push(amount);
        details.TASK.push({
          taskId: tk.id,
          clientId: tk.clientId,
          clientName: tk.clientName,
          dueAt: tk.dueAt.toISOString(),
          completedAt: tk.completedAt?.toISOString() ?? null,
          open: tk.status === 'OPEN',
          daysLate: days,
          amountUsd: money(amount),
        });
      }
      const taskUsd = sum(taskAmounts);
      components.taskPenalty = { usd: money(taskUsd), tasks: taskAmounts.length, available: true };
      parts.push(salesUsd, profitShare, neg(undertime), neg(respUsd), neg(taskUsd));
      extra.profitUsd = money(profitUsd);
    }

    // Qo'lda jarimalar (5.12.8).
    const myFines = fines.filter((f) => f.userId === userId);
    const finesUsd = sum(myFines.map((f) => D(f.amountUsd)));
    components.manualFines = {
      usd: money(finesUsd),
      count: myFines.length,
      // 5.13.1: usta va kuryer kartasida so'mdagi qiymati ham (butun so'mgacha, 5.12.10).
      ...(WORKS_ROLES.includes(role) ? { uzs: money(r0(finesUsd.times(rate))) } : {}),
    };
    for (const f of myFines) {
      details.FINES.push({
        id: f.id,
        amountUsd: money(f.amountUsd),
        amountUzs: money(r0(D(f.amountUsd).times(rate))),
        reason: f.reason,
        createdById: f.createdById,
        createdAt: f.createdAt.toISOString(),
      });
    }
    parts.push(neg(finesUsd));

    if (WORKS_ROLES.includes(role)) {
      // Usta/kuryer ishlari (5.12.9). Manba ulanmagan → `available: false`.
      const w = works?.[userId];
      const uzs = D(w?.totalUzs ?? 0);
      const usd = r2(uzs.dividedBy(rate));
      components.works = {
        usd: money(usd),
        uzs: money(uzs),
        pendingUzs: money(w?.pendingUzs ?? 0),
        pendingCount: w?.pendingCount ?? 0,
        available: !!worksSource,
      };
      for (const it of w?.items ?? []) {
        details.WORKS.push({
          id: it.id,
          at: it.at.toISOString(),
          title: it.title,
          amountUzs: money(it.amountUzs),
          status: it.status,
          ...(it.addedBy ? { addedBy: it.addedBy } : {}),
        });
      }
      parts.push(usd);
    }

    // Oylik davomat jamlanmasi (5.14.2) — hamma rol uchun snapshot'ga.
    const att = months?.byUser.get(userId);
    if (att) extra.attendance = att.totals;

    const totalUsd = sum(parts);
    const totalUzs = r0(totalUsd.times(rate));
    const card: PayrollCard = {
      userId,
      month,
      role,
      state: 'LIVE',
      closure: null,
      rate: { value: rateOut(rate), source: rateInfo.source },
      components,
      totalUsd: money(totalUsd),
      totalUzs: money(totalUzs),
      isNegative: totalUsd.isNegative(),
      computedAt,
    };
    extra.settings = {
      brandRates,
      profitSharePercent: profitPercent,
      responsePenalty: respCfg,
      taskPenalty: taskCfg,
      calcStartDate: calcStart,
      attendance: params,
    };
    extra.fines = details.FINES;
    // Shu oyda amalda bo'lgan jadval versiyalari (ro'yxat validFrom bo'yicha o'sib boradi).
    extra.scheduleVersions = versions.filter(
      (v, i) =>
        v.validFrom < monthEnd &&
        (versions[i + 1]?.validFrom ?? '9999-12-31') > monthFirstDay(month),
    );
    out.set(userId, { card, details, extra });
  }
  return out;
}

// --- Ko'rish (5.12.13, 5.16) ---

function assertCanRead(actor: ServiceActor, userId: string): void {
  if (hasPerm(actor, 'payroll.readAll')) return;
  if (isUserActor(actor) && actor.userId === userId && actor.permissions.has('payroll.readOwn')) {
    return;
  }
  throw new AppError('FORBIDDEN');
}

async function trackedUser(userId: string, snap?: Snapshot) {
  const s = snap ?? (await scheduleCache.get());
  const u = s.users.get(userId);
  if (!u || !isTrackedRole(u.role)) throw new AppError('PAYROLL_USER_INVALID');
  return u;
}

async function activeClosure(userId: string, month: string) {
  return prisma.payrollClosure.findFirst({
    where: { userId, month: dbDate(monthFirstDay(month)), supersededAt: null, deletedAt: null },
  });
}

type ClosureRow = NonNullable<Awaited<ReturnType<typeof activeClosure>>>;

function closedCard(row: ClosureRow): PayrollCard {
  const snap = row.snapshot as unknown as PayrollComputed;
  return {
    ...snap.card,
    state: 'CLOSED',
    closure: {
      id: row.id,
      version: row.version,
      closedAt: row.closedAt.toISOString(),
      closedBy: row.closedById,
    },
  };
}

/** `GET /payroll/:userId?month=&live=` (5.12.13). */
export async function getPayroll(
  actor: ServiceActor,
  userId: string,
  month: string,
  o: { live?: boolean | undefined; now?: Date } = {},
): Promise<PayrollCard> {
  assertCanRead(actor, userId);
  const c = await clock(o.now);
  assertMonthInRange(month, c.today);
  await trackedUser(userId);
  const live = !!o.live && hasPerm(actor, 'payroll.readAll');
  if (!live) {
    const closed = await activeClosure(userId, month);
    if (closed) return closedCard(closed);
  }
  const r = await computeMany([userId], month, o.now ? { now: o.now } : {});
  return r.get(userId)!.card;
}

/** `GET /payroll/:userId/details` — kursor (siljish) bilan. Yopilgan oyda snapshot'dan. */
export async function getPayrollDetails(
  actor: ServiceActor,
  userId: string,
  q: {
    month: string;
    component: PayrollDetailComponent;
    cursor?: string | undefined;
    limit: number;
    live?: boolean | undefined;
  },
  o: { now?: Date } = {},
) {
  assertCanRead(actor, userId);
  const c = await clock(o.now);
  assertMonthInRange(q.month, c.today);
  await trackedUser(userId);
  const live = !!q.live && hasPerm(actor, 'payroll.readAll');
  const closed = live ? null : await activeClosure(userId, q.month);
  const details = closed
    ? (closed.snapshot as unknown as PayrollComputed).details
    : (await computeMany([userId], q.month, o.now ? { now: o.now } : {})).get(userId)!.details;
  const all = details[q.component] ?? [];
  const start = q.cursor ? Number(q.cursor) : 0;
  const items = all.slice(start, start + q.limit);
  const next = start + q.limit < all.length ? String(start + q.limit) : null;
  return { component: q.component, items, total: all.length, nextCursor: next };
}

/** `GET /payroll?month=` — ro'yxat (5.15.4): hamma xodim bir martalik ommaviy so'rovlar bilan. */
export async function listPayroll(actor: ServiceActor & { segment?: Segment }, month: string) {
  if (!hasPerm(actor, 'payroll.readAll')) throw new AppError('FORBIDDEN');
  const c = await clock();
  assertMonthInRange(month, c.today);
  const users = await roster(isUserActor(actor) ? actor.segment : 'RETAIL', month);
  const ids = users.map((u) => u.id);
  const closures = await prisma.payrollClosure.findMany({
    where: {
      userId: { in: ids },
      month: dbDate(monthFirstDay(month)),
      supersededAt: null,
      deletedAt: null,
    },
  });
  const closedBy = new Map(closures.map((r) => [r.userId, r]));
  const live = await computeMany(
    ids.filter((id) => !closedBy.has(id)),
    month,
  );
  return {
    month,
    items: users.map((u) => {
      const cl = closedBy.get(u.id);
      const card = cl ? closedCard(cl) : live.get(u.id)!.card;
      const cmp = card.components as Record<string, { usd?: string } | undefined>;
      const fines = sum(
        ['responsePenalty', 'taskPenalty', 'manualFines'].map((k) => D(cmp[k]?.usd ?? 0)),
      );
      return {
        userId: u.id,
        name: u.name,
        role: u.role,
        state: card.state,
        closureId: card.closure?.id ?? null,
        salaryUsd: cmp.salary?.usd ?? '0.00',
        salesShareUsd: cmp.salesShare?.usd ?? null,
        profitShareUsd: cmp.profitShare?.usd ?? null,
        undertimeUsd: cmp.undertime?.usd ?? null,
        finesUsd: money(fines),
        worksUsd: cmp.works?.usd ?? null,
        totalUsd: card.totalUsd,
        totalUzs: card.totalUzs,
        isNegative: card.isNegative,
      };
    }),
  };
}

// --- Qo'lda jarima va foyda (5.13) ---

function inputChanged(tx: Tx, userId: string, month: string, kind: 'FINE' | 'ADJUSTMENT') {
  later(tx, () => bumpUser(userId, month));
  return publish(tx, 'payroll.input_changed', { userId, month, kind });
}

function requireManage(actor: ServiceActor): void {
  if (!hasPerm(actor, 'payroll.manage')) throw new AppError('FORBIDDEN');
}

export async function addFine(
  actor: ServiceActor,
  userId: string,
  body: { month: string; amountUsd: string; reason?: string | undefined },
) {
  requireManage(actor);
  const c = await clock();
  assertMonthInRange(body.month, c.today);
  await trackedUser(userId);
  const amount = r2(D(body.amountUsd));
  if (!amount.greaterThan(0))
    throw new AppError('VALIDATION_ERROR', { details: { amountUsd: ['MUST_BE_POSITIVE'] } });
  const meta = metaOfAny(actor);
  return transaction(async (tx) => {
    const f = await tx.payrollFine.create({
      data: {
        userId,
        month: dbDate(monthFirstDay(body.month)),
        amountUsd: amount,
        reason: body.reason || null,
        createdById: meta.actorId!,
      },
    });
    await writeAudit(tx, meta, {
      action: 'payroll.fine_add',
      entityType: 'PayrollFine',
      entityId: f.id,
      after: { userId, month: body.month, amountUsd: money(amount), reason: f.reason },
    });
    await inputChanged(tx, userId, body.month, 'FINE');
    return fineView(f);
  });
}

const fineView = (f: {
  id: string;
  userId: string;
  month: Date;
  amountUsd: Prisma.Decimal;
  reason: string | null;
  createdById: string;
  createdAt: Date;
}) => ({
  id: f.id,
  userId: f.userId,
  month: fromDbDate(f.month).slice(0, 7),
  amountUsd: money(f.amountUsd),
  reason: f.reason,
  createdById: f.createdById,
  createdAt: f.createdAt,
});

export async function deleteFine(actor: ServiceActor, id: string): Promise<void> {
  requireManage(actor);
  const meta = metaOfAny(actor);
  await transaction(async (tx) => {
    const f = await tx.payrollFine.findUnique({ where: { id } });
    if (!f || f.deletedAt) throw new AppError('PAYROLL_FINE_NOT_FOUND');
    const res = await tx.payrollFine.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: meta.actorId },
    });
    if (res.count !== 1) throw new AppError('PAYROLL_FINE_NOT_FOUND');
    await writeAudit(tx, meta, {
      action: 'payroll.fine_delete',
      entityType: 'PayrollFine',
      entityId: id,
      before: {
        userId: f.userId,
        month: fromDbDate(f.month).slice(0, 7),
        amountUsd: money(f.amountUsd),
      },
    });
    await inputChanged(tx, f.userId, fromDbDate(f.month).slice(0, 7), 'FINE');
  });
}

export async function putAdjustment(
  actor: ServiceActor,
  userId: string,
  body: { month: string; profitUsd: string; version?: number | undefined },
) {
  requireManage(actor);
  const c = await clock();
  assertMonthInRange(body.month, c.today);
  const u = await trackedUser(userId);
  if (!SALES_ROLES.includes(u.role)) throw new AppError('PAYROLL_USER_INVALID');
  const profit = r2(D(body.profitUsd));
  const meta = metaOfAny(actor);
  const month = dbDate(monthFirstDay(body.month));
  const run = () =>
    transaction(async (tx) => {
      await advisoryLock(tx, `payroll:adj:${userId}:${body.month}`);
      const cur = await tx.payrollAdjustment.findUnique({
        where: { userId_month: { userId, month } },
      });
      const curVersion = cur?.version ?? 0;
      if (body.version !== undefined && body.version !== curVersion) {
        throw new AppError('CONFLICT', { details: { version: curVersion } });
      }
      const saved = await tx.payrollAdjustment.upsert({
        where: { userId_month: { userId, month } },
        create: { userId, month, profitUsd: profit, updatedById: meta.actorId, version: 1 },
        update: { profitUsd: profit, updatedById: meta.actorId, version: curVersion + 1 },
      });
      await writeAudit(tx, meta, {
        action: 'payroll.adjustment_update',
        entityType: 'PayrollAdjustment',
        entityId: `${userId}:${body.month}`,
        before: cur ? { profitUsd: money(cur.profitUsd) } : null,
        after: { profitUsd: money(profit) },
      });
      await inputChanged(tx, userId, body.month, 'ADJUSTMENT');
      return {
        userId,
        month: body.month,
        profitUsd: money(saved.profitUsd),
        version: saved.version,
        updatedAt: saved.updatedAt,
      };
    });
  try {
    return await run();
  } catch (err) {
    // Birinchi qator bir vaqtda yaratilsa (P2002): versiya bilan qayta urinish → 409 yoki yangilash.
    if (isUniqueViolation(err)) return run();
    throw err;
  }
}

// --- Oyni yopish (5.14) ---

export async function closeMonth(actor: ServiceActor, userId: string, month: string) {
  requireManage(actor);
  const c = await clock();
  if (month > monthOf(c.today)) throw new AppError('PAYROLL_MONTH_NOT_STARTED');
  assertMonthInRange(month, c.today);
  const u = await trackedUser(userId);
  const meta = metaOfAny(actor);
  const mDate = dbDate(monthFirstDay(month));
  try {
    return await transaction(async (tx) => {
      // Ikki admin bir vaqtda yopsa: navbat bilan (5.14.2).
      await advisoryLock(tx, `payroll:close:${userId}:${month}`);
      const computed = (await computeMany([userId], month, { bypassCache: true })).get(userId)!;
      const prev = await tx.payrollClosure.findMany({
        where: { userId, month: mDate },
        select: { id: true, version: true, supersededAt: true, deletedAt: true },
      });
      const version = prev.reduce((m, p) => Math.max(m, p.version), 0) + 1;
      const now = new Date();
      await tx.payrollClosure.updateMany({
        where: { userId, month: mDate, supersededAt: null, deletedAt: null },
        data: { supersededAt: now },
      });
      const row = await tx.payrollClosure.create({
        data: {
          userId,
          month: mDate,
          version,
          totalUsd: computed.card.totalUsd,
          totalUzs: computed.card.totalUzs,
          rate: computed.card.rate.value,
          rateSource: computed.card.rate.source,
          snapshot: { ...computed, userName: u.name } as unknown as Prisma.InputJsonValue,
          closedById: meta.actorId!,
          closedAt: now,
        },
      });
      await writeAudit(tx, meta, {
        action: 'payroll.close',
        entityType: 'PayrollClosure',
        entityId: row.id,
        after: {
          userId,
          month,
          version,
          totalUsd: computed.card.totalUsd,
          totalUzs: computed.card.totalUzs,
        },
      });
      await publish(tx, 'payroll.closed', { userId, month, version, closureId: row.id });
      later(tx, () => bumpUser(userId, month));
      return closureView(row, u.name);
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('CONFLICT');
    throw err;
  }
}

const closureView = (r: ClosureRow, name?: string | null, closedByName?: string | null) => ({
  id: r.id,
  userId: r.userId,
  ...(name !== undefined ? { name } : {}),
  month: fromDbDate(r.month).slice(0, 7),
  version: r.version,
  totalUsd: money(r.totalUsd),
  totalUzs: money(r.totalUzs),
  rate: rateOut(r.rate),
  rateSource: r.rateSource,
  closedAt: r.closedAt,
  closedById: r.closedById,
  ...(closedByName !== undefined ? { closedByName } : {}),
  supersededAt: r.supersededAt,
  deletedAt: r.deletedAt,
  deletedById: r.deletedById,
  deleteReason: r.deleteReason,
});

export async function listClosures(actor: ServiceActor, userId: string, all?: boolean) {
  assertCanRead(actor, userId);
  const showAll = !!all && hasPerm(actor, 'payroll.readAll');
  const rows = await prisma.payrollClosure.findMany({
    where: { userId, ...(showAll ? {} : { supersededAt: null, deletedAt: null }) },
    orderBy: [{ month: 'desc' }, { version: 'desc' }],
  });
  const names = new Map(
    (await getBasicUsers([...new Set(rows.map((r) => r.closedById))])).map((u) => [u.id, u.name]),
  );
  return { items: rows.map((r) => closureView(r, undefined, names.get(r.closedById) ?? null)) };
}

async function findClosure(actor: ServiceActor, id: string) {
  const row = await prisma.payrollClosure.findUnique({ where: { id } });
  if (!row) throw new AppError('PAYROLL_CLOSURE_NOT_FOUND');
  assertCanRead(actor, row.userId);
  return row;
}

export async function getClosure(actor: ServiceActor, id: string) {
  const row = await findClosure(actor, id);
  const snap = row.snapshot as unknown as PayrollComputed & { userName?: string };
  return { ...closureView(row, snap.userName ?? null), snapshot: row.snapshot };
}

export async function closureCsv(
  actor: ServiceActor,
  id: string,
): Promise<{ filename: string; body: string }> {
  const row = await findClosure(actor, id);
  const snap = row.snapshot as unknown as { userName?: string };
  const [user] = await getBasicUsers([row.userId]);
  const name = snap.userName ?? user?.name ?? '';
  const month = fromDbDate(row.month).slice(0, 7);
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  // Formula injection: `=`, `+`, `-`, `@`, tab yoki CR bilan boshlangan matn katagi Excel'da
  // formula bo'lib ishlamasin — oldiga `'` qo'yiladi (OWASP CSV injection). Faqat matn (ism):
  // manfiy summa (`-12.50`) son bo'lib qolishi kerak.
  const text = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
  const line = (vs: string[]) => `${vs.map(cell).join(',')}\r\n`;
  return {
    filename: `payroll-${month}-v${row.version}.csv`,
    body: `\uFEFF${line(['name', 'month', 'version', 'USD', 'UZS'])}${line([
      text(name),
      month,
      String(row.version),
      money(row.totalUsd),
      money(row.totalUzs),
    ])}`,
  };
}

export async function deleteClosure(actor: ServiceActor, id: string, reason?: string) {
  requireManage(actor);
  const meta = metaOfAny(actor);
  await transaction(async (tx) => {
    const row = await tx.payrollClosure.findUnique({ where: { id } });
    if (!row || row.deletedAt) throw new AppError('PAYROLL_CLOSURE_NOT_FOUND');
    const month = fromDbDate(row.month).slice(0, 7);
    await advisoryLock(tx, `payroll:close:${row.userId}:${month}`);
    const res = await tx.payrollClosure.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: meta.actorId, deleteReason: reason || null },
    });
    if (res.count !== 1) throw new AppError('PAYROLL_CLOSURE_NOT_FOUND');
    await writeAudit(tx, meta, {
      action: 'payroll.closure_delete',
      entityType: 'PayrollClosure',
      entityId: id,
      before: { userId: row.userId, month, version: row.version, totalUsd: money(row.totalUsd) },
      after: { reason: reason || null },
    });
    await publish(tx, 'payroll.closure_deleted', { closureId: id, userId: row.userId, month });
    later(tx, () => bumpUser(row.userId, month));
  });
}
