import { randomUUID } from 'node:crypto';
import {
  computeDay,
  isTrackedRole,
  minutesFromBits,
  type DayParams,
  type DayResult,
  type Segment,
} from '@azauto/shared';
import { isUserActor, metaOfAny, type Actor, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { advisoryLock, prisma, transaction, withTx, type Tx } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import type { TodayAttendance } from '../../lib/staff.js';
import { addDays } from '../../lib/time.js';
import { writeAudit } from '../audit/audit.service.js';
import { getSetting, settingsStore, updateSettings } from '../settings/settings.service.js';
import { getBasicUsers } from '../users/users.service.js';
import {
  classifyDate,
  FREEZE_LOCK,
  flushActivity,
  isLearned,
  learnFromGps,
  writeActivity,
} from './activity.js';
import {
  assertMonthInRange,
  clock,
  dayClock,
  dayParams,
  dbDate,
  fromDbDate,
  hasPerm,
  hhmmMs,
  localMinute,
  localMinuteUtc,
  monthDays,
  MINUTE_MS,
  type Clock,
  type DayClock,
} from './common.js';
import { afterMarksChanged, createMark, lockDay, markView, openState } from './marks.js';
import {
  loadDayOffs,
  resolveDay,
  scheduleCache,
  versionAt,
  normMinutes,
  type DayOffMap,
  type ResolvedDay,
  type Snapshot,
} from './schedule.cache.js';
import { roster, trackedStaff } from './schedule.service.js';
import { publish } from './staff.events.js';
import { checkGps, inConfiguredNetwork, normalizeIp, sameNetwork, zoneConfig } from './zone.js';

/** Davomat: belgilar, kunlik hisob, ko'rinishlar, eslatma shartlari (5.8–5.11). */

// --- Kun ma'lumoti (5.9.2): faollik va belgilar, ommaviy ---

export interface DayData {
  bits: Map<string, string>;
  marks: Map<string, Array<{ ms: number; kind: 'IN' | 'OUT'; at: Date }>>;
}

const k = (userId: string, date: string) => `${userId}|${date}`;

/**
 * Faollik nuqtalari: zonadagi `REQUEST`/`GPS`, hamma `MESSAGE`, `CALL`, `EXTERNAL` daqiqalari
 * (`bit_or` bilan bitta so'rov) va o'chirilmagan belgilar (bitta so'rov). Oraliq `[from, to)`.
 */
export async function loadDayData(
  userIds: string[],
  from: string,
  to: string,
  tz: string,
): Promise<DayData> {
  const out: DayData = { bits: new Map(), marks: new Map() };
  if (!userIds.length) return out;
  const [acts, marks] = await Promise.all([
    prisma.$queryRaw<Array<{ userId: string; date: string; bits: string }>>`
      SELECT "userId", date::text AS date, bit_or(minutes)::text AS bits FROM "ActivityBucket"
      WHERE "userId" = ANY(${userIds}::uuid[]) AND date >= ${from}::date AND date < ${to}::date
        AND (kind IN ('MESSAGE', 'CALL', 'EXTERNAL') OR "inZone" = true)
      GROUP BY "userId", date`,
    prisma.attendanceMark.findMany({
      where: {
        userId: { in: userIds },
        date: { gte: dbDate(from), lt: dbDate(to) },
        deletedAt: null,
      },
      orderBy: [{ at: 'asc' }, { id: 'asc' }],
      select: { userId: true, date: true, at: true, kind: true },
    }),
  ]);
  for (const a of acts) out.bits.set(k(a.userId, a.date), a.bits);
  const clocks = new Map<string, DayClock>();
  for (const m of marks) {
    const date = fromDbDate(m.date);
    let dc = clocks.get(date);
    if (!dc) {
      dc = dayClock(date, tz);
      clocks.set(date, dc);
    }
    const key = k(m.userId, date);
    const list = out.marks.get(key) ?? [];
    // Mahalliy soat bo'yicha ms: faollik bitlari va jadval bilan bir o'lchovda (DST kunida ham).
    list.push({ ms: dc.toWall(m.at), kind: m.kind, at: m.at });
    out.marks.set(key, list);
  }
  return out;
}

export interface DayCalc {
  resolved: ResolvedDay;
  result: DayResult;
  clock: DayClock;
}

export function calcDay(
  snap: Snapshot,
  offs: DayOffMap,
  data: DayData,
  userId: string,
  date: string,
  c: Clock,
  params: DayParams,
  calcStartDate: string | null,
): DayCalc {
  const resolved = resolveDay(snap, userId, date, offs);
  const bits = data.bits.get(k(userId, date));
  const result = computeDay({
    date,
    today: c.today,
    nowMs: c.nowMs,
    calcStartDate,
    employed: resolved.employed,
    isDayOff: resolved.isDayOff,
    startMs: hhmmMs(resolved.startTime),
    normMinutes: resolved.dailyNormMinutes,
    activityMinutes: bits ? minutesFromBits(bits) : [],
    marks: data.marks.get(k(userId, date)) ?? [],
    params,
  });
  return { resolved, result, clock: dayClock(date, c.tz) };
}

const atOf = (dc: DayClock, ms: number | null) => (ms === null ? null : dc.toUtc(ms));

// --- Bugun (5.10.3) ---

function todayCell(d: DayCalc, data: DayData, userId: string): TodayAttendance {
  const marks = data.marks.get(k(userId, d.result.date)) ?? [];
  const lastOut = [...marks].reverse().find((m) => m.kind === 'OUT');
  const firstAt = atOf(d.clock, d.result.firstMs);
  const extra = {
    ...(firstAt ? { firstAt } : {}),
    ...(lastOut && d.result.left ? { leftAt: lastOut.at } : {}),
    ...(d.result.lateMinutes > 0 ? { lateMinutes: d.result.lateMinutes } : {}),
  };
  if (d.resolved.isDayOff) return { state: 'DAY_OFF', ...extra };
  if (d.result.left) return { state: 'LEFT', ...extra };
  if (d.result.hasPoints) return { state: 'AT_WORK', ...extra };
  return { state: 'NOT_ARRIVED', ...extra };
}

/** `getTodayAttendance(userIds, date?)` (S.3.6). Holat nomlari 5-modulniki (S.10, 42). */
export async function getTodayAttendance(
  userIds: string[],
  date?: string,
): Promise<Map<string, TodayAttendance>> {
  const out = new Map<string, TodayAttendance>();
  if (!userIds.length) return out;
  const c = await clock();
  const day = date ?? c.today;
  const [snap, params, calcStart] = await Promise.all([
    scheduleCache.get(),
    dayParams(),
    getSetting('payroll.calcStartDate'),
  ]);
  const [offs, data] = await Promise.all([
    loadDayOffs(snap, userIds, day, addDays(day, 1)),
    loadDayData(userIds, day, addDays(day, 1), c.tz),
  ]);
  for (const id of userIds) {
    out.set(id, todayCell(calcDay(snap, offs, data, id, day, c, params, calcStart), data, id));
  }
  return out;
}

export async function todayView(actor: Actor, date?: string) {
  const c = await clock();
  const day = date ?? c.today;
  const users = actor.permissions.has('attendance.manage')
    ? await roster(actor.segment, day.slice(0, 7))
    : [{ id: actor.userId, name: '', role: actor.role }];
  const names =
    users[0]?.name === ''
      ? new Map((await getBasicUsers([actor.userId])).map((u) => [u.id, u.name]))
      : null;
  const cells = await getTodayAttendance(
    users.map((u) => u.id),
    day,
  );
  return {
    date: day,
    items: users.map((u) => ({
      userId: u.id,
      name: names?.get(u.id) ?? u.name,
      role: u.role,
      ...cells.get(u.id)!,
    })),
  };
}

// --- Kunma-kun (5.10.1) va oylik jamlanma (5.10.4) ---

function assertViewAccess(actor: Actor, userId: string): void {
  if (actor.permissions.has('attendance.manage')) return;
  if (actor.userId === userId && actor.permissions.has('attendance.self')) return;
  throw new AppError('FORBIDDEN');
}

interface MonthCalc {
  days: DayCalc[];
  totals: {
    workedDays: number;
    workedMinutes: number;
    lateMinutes: number;
    lateDays: number;
    undertimeMinutes: number;
    absentDays: number;
    notEmployedDays: number;
  };
  /** 5.12.5: kam ishlangan + «ishda emas» (bugundan oldingi, hisob boshlanishidan keyingi). */
  payrollUndertimeMinutes: number;
  /** 5.12.5: oyning hamma kunlaridan dam olish bo'lmaganlarining me'yorlari. */
  monthNormMinutes: number;
}

/** Bir nechta xodimning oy hisobi: 2 so'rov (faollik, belgilar) + dam olishlar. */
export async function computeMonths(
  userIds: string[],
  month: string,
  c: Clock,
): Promise<{ byUser: Map<string, MonthCalc>; snap: Snapshot; data: DayData }> {
  const [snap, params, calcStart] = await Promise.all([
    scheduleCache.get(),
    dayParams(),
    getSetting('payroll.calcStartDate'),
  ]);
  const days = monthDays(month);
  const to = addDays(days.at(-1)!, 1);
  const [offs, data] = await Promise.all([
    loadDayOffs(snap, userIds, days[0]!, to),
    loadDayData(userIds, days[0]!, to, c.tz),
  ]);
  const byUser = new Map<string, MonthCalc>();
  for (const id of userIds) {
    const m: MonthCalc = {
      days: [],
      totals: {
        workedDays: 0,
        workedMinutes: 0,
        lateMinutes: 0,
        lateDays: 0,
        undertimeMinutes: 0,
        absentDays: 0,
        notEmployedDays: 0,
      },
      payrollUndertimeMinutes: 0,
      monthNormMinutes: 0,
    };
    for (const date of days) {
      const d = calcDay(snap, offs, data, id, date, c, params, calcStart);
      m.days.push(d);
      const r = d.result;
      if (!d.resolved.isDayOff) m.monthNormMinutes += d.resolved.dailyNormMinutes;
      if (r.flags.includes('FUTURE')) continue;
      if (r.hasPoints) {
        m.totals.workedDays += 1;
        m.totals.workedMinutes += r.workedMinutes;
      }
      if (r.lateMinutes > 0) {
        m.totals.lateDays += 1;
        m.totals.lateMinutes += r.lateMinutes;
      }
      m.totals.undertimeMinutes += r.undertimeMinutes;
      if (r.absent) m.totals.absentDays += 1;
      if (r.flags.includes('NOT_EMPLOYED')) m.totals.notEmployedDays += 1;
      m.payrollUndertimeMinutes += r.undertimeMinutes + r.notEmployedMinutes;
    }
    byUser.set(id, m);
  }
  return { byUser, snap, data };
}

function scheduleSummary(snap: Snapshot, userId: string, date: string) {
  const list = snap.versions.get(userId);
  const v = versionAt(list, date) ?? list?.[0] ?? null;
  const base = v ?? {
    startTime: snap.defaults.start,
    endTime: snap.defaults.end,
    dailyNormMinutes: null,
  };
  return {
    start: base.startTime,
    end: base.endTime,
    dailyNormMinutes: normMinutes(base, snap.defaults.lunchMinutes),
  };
}

export async function attendanceDays(
  actor: Actor,
  q: { userId?: string | undefined; month: string },
) {
  const userId = q.userId ?? actor.userId;
  assertViewAccess(actor, userId);
  const c = await clock();
  assertMonthInRange(q.month, c.today);
  const snap0 = await scheduleCache.get();
  const u = snap0.users.get(userId);
  if (!u || !isTrackedRole(u.role)) throw new AppError('ATTENDANCE_NOT_TRACKED');
  const { byUser, snap } = await computeMonths([userId], q.month, c);
  const m = byUser.get(userId)!;
  const params = await dayParams();
  const lastDay = m.days.at(-1)!.result.date;
  return {
    userId,
    month: q.month,
    schedule: scheduleSummary(snap, userId, lastDay < c.today ? lastDay : c.today),
    totals: m.totals,
    days: [...m.days].reverse().map((d) => ({
      date: d.result.date,
      weekday: new Date(`${d.result.date}T00:00:00Z`).getUTCDay() || 7,
      firstAt: atOf(d.clock, d.result.firstMs),
      lastAt: atOf(d.clock, d.result.lastMs),
      open: d.result.open,
      workedMinutes: d.result.workedMinutes,
      lateMinutes: d.result.lateMinutes,
      undertimeMinutes: d.result.undertimeMinutes,
      flags: d.result.flags,
      dayOffSource: d.resolved.dayOffSource,
    })),
    params,
  };
}

export async function attendanceSummary(actor: Actor, month: string) {
  const c = await clock();
  assertMonthInRange(month, c.today);
  const users = await roster(actor.segment, month);
  const ids = users.map((u) => u.id);
  const { byUser, snap, data } = await computeMonths(ids, month, c);
  const params = await dayParams();
  const calcStart = await getSetting('payroll.calcStartDate');
  const offs = await loadDayOffs(snap, ids, c.today, addDays(c.today, 1));
  const todayData =
    month === c.today.slice(0, 7)
      ? data
      : await loadDayData(ids, c.today, addDays(c.today, 1), c.tz);
  return {
    month,
    items: users.map((u) => {
      const m = byUser.get(u.id)!;
      const today = todayCell(
        calcDay(snap, offs, todayData, u.id, c.today, c, params, calcStart),
        todayData,
        u.id,
      );
      return { userId: u.id, name: u.name, role: u.role, today, ...m.totals };
    }),
  };
}

// --- Belgilar ro'yxati (5.10.2) ---

export async function listMarks(actor: Actor, q: { userId?: string | undefined; date: string }) {
  const userId = q.userId ?? actor.userId;
  assertViewAccess(actor, userId);
  const rows = await prisma.attendanceMark.findMany({
    where: { userId, date: dbDate(q.date) },
    orderBy: [{ at: 'asc' }, { id: 'asc' }],
  });
  const people = await getBasicUsers(
    rows.flatMap((r) => [r.createdById, r.deletedById]).filter((x): x is string => !!x),
  );
  const names = new Map(people.map((p) => [p.id, p.name]));
  return {
    items: rows.map((r) => ({
      ...markView(r),
      createdByName: r.createdById ? (names.get(r.createdById) ?? null) : null,
      deletedByName: r.deletedById ? (names.get(r.deletedById) ?? null) : null,
    })),
  };
}

// --- Qo'lda «Ishga keldim / Ketdim» (5.8.4, 5.8.7) ---

export interface CheckInput {
  userId: string;
  via: 'CRM' | 'BOT';
  location?: { lat: number; lng: number; accuracy?: number | null | undefined } | null | undefined;
}

async function assertTrackedUser(userId: string, db: Tx | typeof prisma = prisma) {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, isActive: true, deletedAt: true },
  });
  if (!u || !isTrackedRole(u.role) || !u.isActive || u.deletedAt) {
    throw new AppError('ATTENDANCE_NOT_TRACKED');
  }
}

type Opts = { tx?: Tx };

async function check(kind: 'IN' | 'OUT', input: CheckInput, actor: ServiceActor, opts: Opts = {}) {
  if (!hasPerm(actor, 'attendance.self')) throw new AppError('FORBIDDEN');
  if (isUserActor(actor) && actor.userId !== input.userId) throw new AppError('FORBIDDEN');
  await assertTrackedUser(input.userId, opts.tx);
  const cfg = await zoneConfig();
  // 1. Zona sozlanmagan.
  if (!cfg.configured) throw new AppError('ATTENDANCE_ZONE_NOT_CONFIGURED');
  const c = await clock();
  const ip = isUserActor(actor) && input.via === 'CRM' ? normalizeIp(actor.ip) : null;
  const deviceType = isUserActor(actor) && input.via === 'CRM' ? actor.deviceType : null;
  return withTx(opts.tx, async (tx) => {
    await lockDay(tx, input.userId, c.today);
    // 2. Holat.
    const st = await openState(tx, input.userId, c.today);
    if (kind === 'IN' && st.open) {
      throw new AppError('ATTENDANCE_ALREADY_IN', { details: { since: st.since } });
    }
    if (kind === 'OUT' && !st.open) throw new AppError('ATTENDANCE_NOT_IN');
    // 3. Zona.
    let method: 'MANUAL_NETWORK' | 'MANUAL_GPS' | 'BOT_GPS';
    let gps: { distanceM: number | null; id: string | null; name: string | null } | null = null;
    const loc = input.location ?? null;
    if (
      input.via === 'CRM' &&
      ip &&
      (inConfiguredNetwork(cfg, ip) || (await isLearned(c.today, ip)))
    ) {
      method = 'MANUAL_NETWORK';
    } else if (loc) {
      const g = checkGps(cfg, {
        lat: loc.lat,
        lng: loc.lng,
        // 5.8.7: bot faqat GPS, aniqlik hisobga olinmaydi.
        accuracy: input.via === 'BOT' ? null : (loc.accuracy ?? null),
      });
      if (!g.nearest) throw new AppError('ATTENDANCE_NOT_IN_ZONE');
      if (!g.ok) throw new AppError('ATTENDANCE_TOO_FAR', { details: { distanceM: g.distanceM } });
      method = input.via === 'BOT' ? 'BOT_GPS' : 'MANUAL_GPS';
      gps = { distanceM: g.distanceM, id: g.nearest.id, name: g.nearest.name };
    } else {
      throw new AppError('ATTENDANCE_NOT_IN_ZONE');
    }
    // 4. Belgi.
    const mark = await createMark(tx, {
      userId: input.userId,
      date: c.today,
      at: c.now,
      kind,
      method,
      deviceType,
      ip,
      lat: loc?.lat ?? null,
      lng: loc?.lng ?? null,
      accuracyM: input.via === 'BOT' ? null : (loc?.accuracy ?? null),
      distanceM: gps?.distanceM ?? null,
      locationId: gps?.id ?? null,
      locationName: gps?.name ?? null,
      createdById: metaOfAny(actor).actorId,
    });
    return markView(mark);
  });
}

/**
 * `attendanceService.checkIn` / `checkOut` (S.3.6). Xato kodlari CRM va bot uchun bir xil.
 * `opts.tx` berilsa shu tranzaksiyada ishlaydi (S.1.4).
 */
export const attendanceService = {
  checkIn: (input: CheckInput, actor: ServiceActor, opts?: Opts) => check('IN', input, actor, opts),
  checkOut: (input: CheckInput, actor: ServiceActor, opts?: Opts) =>
    check('OUT', input, actor, opts),
};

/** `GET /attendance/me` — tepa panel tugmasi. */
export async function attendanceMe(actor: Actor) {
  const c = await clock();
  const cfg = await zoneConfig();
  const tracked = isTrackedRole(actor.role);
  const st = await openState(prisma, actor.userId, c.today);
  return {
    tracked,
    zoneConfigured: cfg.configured,
    open: st.open,
    ...(st.since ? { since: st.since } : {}),
    leftToday: st.left,
    ...(st.lastOutAt ? { lastOutAt: st.lastOutAt } : {}),
  };
}

// --- Joylashuv ping'i (5.8.3) ---

export async function ping(
  actor: Actor,
  body: { lat: number; lng: number; accuracyM?: number | undefined },
) {
  if (!isTrackedRole(actor.role)) return;
  // Daqiqasiga 1 tadan ko'p ping jimgina tashlab yuboriladi. Redis xatosi so'rovni buzmaydi
  // (5.7.3): cheklov tekshirilmaydi, javob baribir `204` (5.8.3); GPS faollik yozuvi ham Redis'ga
  // tayanadi va o'zi xatoni yutadi, IP o'rganish (bazada) esa ishlayveradi.
  let ok: string | null = 'OK';
  try {
    ok = await redis.set(`att:ping:${actor.userId}`, '1', 'EX', 60, 'NX');
  } catch (err) {
    logger.error({ err, userId: actor.userId }, 'ping: Redis cheklovi tekshirilmadi');
  }
  if (!ok) return;
  const cfg = await zoneConfig();
  if (!cfg.locations.length) return;
  const g = checkGps(cfg, { lat: body.lat, lng: body.lng, accuracy: body.accuracyM ?? null });
  if (!g.ok) return;
  const c = await clock();
  await writeActivity(
    {
      userId: actor.userId,
      at: c.now,
      kind: 'GPS',
      sourceKey: 'gps',
      deviceType: actor.deviceType,
    },
    c.tz,
  );
  const ip = normalizeIp(actor.ip);
  if (actor.deviceType === 'WEB' && ip) await learnFromGps(c.today, ip);
}

// --- Admin tuzatishi (5.8.6) ---

export async function createAdminMark(
  actor: ServiceActor,
  body: { userId: string; at: string; kind: 'IN' | 'OUT'; comment?: string | undefined },
  opts: Opts = {},
) {
  const at = new Date(body.at);
  if (at.getTime() > Date.now() + 5 * MINUTE_MS) throw new AppError('ATTENDANCE_MARK_INVALID');
  const u = await (opts.tx ?? prisma).user.findUnique({
    where: { id: body.userId },
    select: { role: true },
  });
  if (!u || !isTrackedRole(u.role)) throw new AppError('ATTENDANCE_NOT_TRACKED');
  const c = await clock();
  const { date } = localMinute(at, c.tz);
  const meta = metaOfAny(actor);
  return withTx(opts.tx, async (tx) => {
    await lockDay(tx, body.userId, date);
    const mark = await createMark(tx, {
      userId: body.userId,
      date,
      at,
      kind: body.kind,
      method: 'ADMIN',
      comment: body.comment ?? null,
      createdById: meta.actorId,
    });
    await writeAudit(tx, meta, {
      action: 'attendance.mark_create',
      entityType: 'AttendanceMark',
      entityId: mark.id,
      after: {
        userId: body.userId,
        at: at.toISOString(),
        kind: body.kind,
        comment: body.comment ?? null,
      },
    });
    return markView(mark);
  });
}

export async function deleteMark(actor: ServiceActor, id: string): Promise<void> {
  const meta = metaOfAny(actor);
  await transaction(async (tx) => {
    const m = await tx.attendanceMark.findUnique({ where: { id } });
    if (!m || m.deletedAt) throw new AppError('ATTENDANCE_MARK_NOT_FOUND');
    const date = fromDbDate(m.date);
    await lockDay(tx, m.userId, date);
    const res = await tx.attendanceMark.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: meta.actorId },
    });
    if (res.count !== 1) throw new AppError('ATTENDANCE_MARK_NOT_FOUND');
    await writeAudit(tx, meta, {
      action: 'attendance.mark_delete',
      entityType: 'AttendanceMark',
      entityId: id,
      before: { userId: m.userId, at: m.at.toISOString(), kind: m.kind, method: m.method },
    });
    await publish(tx, 'attendance.mark_deleted', { userId: m.userId, markId: id });
    await afterMarksChanged(tx, m.userId, date);
  });
}

// --- Avtomatik «ketdi» (5.8.5) ---

/**
 * Oddiy (har 10 daqiqalik) ishga tushirishda ko'riladigan o'tgan kunlar: oxirgi
 * `AUTO_CLOSE_LOOKBACK_DAYS` kun (= Redis faollik kalitining yashash muddati, 5.7.3) va oxirgi
 * qotirilgan kundan keyingi hamma kunlar. Butun jadval bo'ylab `DISTINCT ON` har 10 daqiqada
 * qilinmaydi. Worker ishga tushganda (`full`) hamma kunlar ko'riladi (5.8.5, 4-band).
 */
export const AUTO_CLOSE_LOOKBACK_DAYS = 3;

export async function autoCloseAttendance(o: { now?: Date; full?: boolean } = {}) {
  // 1. Avval iflos faollik to'liq bazaga.
  await flushActivity(o);
  const c = await clock(o.now);
  const cfg = await zoneConfig();
  const lastFrozen = await prisma.$queryRaw<Array<{ d: string | null }>>`
    SELECT max(date)::text AS d FROM "ActivityBucket" WHERE frozen`;
  const through = lastFrozen[0]?.d ?? null;
  const recent = addDays(c.today, -AUTO_CLOSE_LOOKBACK_DAYS);
  // `null` — pastki chegara yo'q (to'liq ko'rish).
  const from = o.full || !through ? null : through < recent ? addDays(through, 1) : recent;
  const fromSql = from ?? '0001-01-01';

  // 2. Tasnif va qotirish bitta tranzaksiyada, flush bilan bir qulf ostida (5.7.5): oraliqda
  // boshqa worker yozgan qator tasniflanmay (`inZone = NULL`) qotib qolmaydi, qotirilgandan
  // keyin esa flush o'sha kunga yozmaydi.
  const frozen = await transaction(async (tx) => {
    await advisoryLock(tx, FREEZE_LOCK);
    const pastDates = await tx.$queryRaw<Array<{ date: string }>>`
      SELECT DISTINCT date::text AS date FROM "ActivityBucket"
      WHERE date >= ${fromSql}::date AND date < ${c.today}::date AND NOT frozen`;
    for (const d of pastDates) await classifyDate(d.date, cfg, tx);
    return tx.$executeRaw`
      UPDATE "ActivityBucket" SET frozen = true
      WHERE date >= ${fromSql}::date AND date < ${c.today}::date AND NOT frozen`;
  });

  // 3. Oxirgi o'chirilmagan belgisi `IN` bo'lgan o'tgan kunlar (`date` indeksi bilan cheklangan).
  const open = await prisma.$queryRaw<
    Array<{ id: string; userId: string; date: string; kind: string; at: Date }>
  >`
    SELECT * FROM (
      SELECT DISTINCT ON ("userId", date) id, "userId", date::text AS date, kind::text AS kind, at
      FROM "AttendanceMark"
      WHERE "deletedAt" IS NULL AND date >= ${fromSql}::date AND date < ${c.today}::date
      ORDER BY "userId", date, at DESC, id DESC) x
    WHERE x.kind = 'IN'`;
  let closed = 0;
  for (const m of open) {
    const lastRows = await prisma.$queryRaw<Array<{ bits: string | null }>>`
      SELECT bit_or(minutes)::text AS bits FROM "ActivityBucket"
      WHERE "userId" = ${m.userId}::uuid AND date = ${m.date}::date AND "inZone" = true`;
    const bits = lastRows[0]?.bits ?? null;
    const lastMin = bits ? bits.lastIndexOf('1') : -1;
    const lastAct = lastMin >= 0 ? localMinuteUtc(m.date, lastMin, c.tz).getTime() : 0;
    const at = new Date(Math.max(m.at.getTime(), lastAct));
    const ok = await transaction(async (tx) => {
      await lockDay(tx, m.userId, m.date);
      const st = await openState(tx, m.userId, m.date);
      if (!st.open) return false;
      await createMark(tx, {
        userId: m.userId,
        date: m.date,
        at,
        kind: 'OUT',
        method: 'AUTO_CLOSE',
      });
      return true;
    });
    if (ok) closed += 1;
  }
  return { closed, frozen };
}

// --- Davomat zonasi API (5.6.5) ---

export async function zoneView(actor: Actor) {
  const c = await clock();
  const cfg = await zoneConfig();
  const ip = normalizeIp(actor.ip);
  const learned = await prisma.learnedOfficeNetwork.findMany({
    where: { date: dbDate(c.today) },
    orderBy: { learnedAt: 'asc' },
  });
  return {
    currentIp: ip,
    currentIsOffice: !!ip && (inConfiguredNetwork(cfg, ip) || learned.some((l) => l.ip === ip)),
    networks: cfg.networks,
    locations: cfg.locations,
    radiusMeters: cfg.radiusMeters,
    learnedToday: learned.map((l) => ({ ip: l.ip, reason: l.reason, learnedAt: l.learnedAt })),
  };
}

async function saveSetting(
  key: 'attendance.officeNetworks' | 'attendance.officeLocations',
  value: unknown,
  actor: Actor,
) {
  const d = await settingsStore.describe(key, actor.segment);
  await updateSettings([{ key, scope: 'GLOBAL', value, version: d.version }], metaOfAny(actor));
}

export async function addCurrentNetwork(actor: Actor, label?: string) {
  const ip = normalizeIp(actor.ip);
  if (!ip) throw new AppError('ZONE_NETWORK_INVALID');
  const cfg = await zoneConfig();
  if (!cfg.networks.some((n) => sameNetwork(n.ip, ip))) {
    await saveSetting(
      'attendance.officeNetworks',
      [
        ...cfg.networks,
        { ip, label: label ?? null, addedAt: new Date().toISOString(), addedById: actor.userId },
      ],
      actor,
    );
  }
  return zoneView(actor);
}

export async function removeNetwork(actor: Actor, ip: string) {
  const cfg = await zoneConfig();
  const target = normalizeIp(ip) ?? ip;
  const next = cfg.networks.filter((n) => n.ip !== target);
  if (next.length !== cfg.networks.length)
    await saveSetting('attendance.officeNetworks', next, actor);
}

export async function addLocation(actor: Actor, body: { name: string; lat: number; lng: number }) {
  const cfg = await zoneConfig();
  const loc = { id: randomUUID(), name: body.name, lat: body.lat, lng: body.lng };
  await saveSetting('attendance.officeLocations', [...cfg.locations, loc], actor);
  return loc;
}

export async function removeLocation(actor: Actor, id: string) {
  const cfg = await zoneConfig();
  if (!cfg.locations.some((l) => l.id === id)) throw new AppError('ZONE_LOCATION_NOT_FOUND');
  await saveSetting(
    'attendance.officeLocations',
    cfg.locations.filter((l) => l.id !== id),
    actor,
  );
}

// --- Davomat eslatmalari sharti (5.11) ---

async function todayContext(at: Date, userIds: string[]) {
  const c = await clock(at);
  const snap = await scheduleCache.get();
  const offs = await loadDayOffs(snap, userIds, c.today, addDays(c.today, 1));
  return { c, snap, offs };
}

/**
 * Eslatma oladigan xodimlar: rol mos, faol, o'chirilmagan va `staff.hiddenUserIds` da emas.
 * Yashirilgan xizmat akkauntlari (5.2.4, «Meta Review») ertalabki «Jamoa»da ham yo'q (5.11.3):
 * ularga «ish boshlamadi» eslatmasi va adminlarga «Keldim bosmadi» xabari ham yuborilmaydi.
 */
async function activeUsers(snap: Snapshot, roles: string[]) {
  const hidden = new Set(await getSetting('staff.hiddenUserIds'));
  return [...snap.users.values()].filter(
    (u) => roles.includes(u.role) && u.isActive && !u.deleted && !hidden.has(u.id),
  );
}

export const attendanceReminders = {
  /** 5.11.1: operator yoki optom menejer ish boshlamadi. */
  async staffNotStarted(at: Date): Promise<Array<{ userId: string; scheduleStart: Date }>> {
    const snap0 = await scheduleCache.get();
    const users = (await activeUsers(snap0, ['OPERATOR', 'WHOLESALE_MANAGER'])).map((u) => u.id);
    const { c, snap, offs } = await todayContext(at, users);
    const r = (await getSetting('attendance.reminders')).staffNotStarted;
    const dc = dayClock(c.today, c.tz);
    const cand: Array<{ userId: string; scheduleStart: Date }> = [];
    for (const id of users) {
      const d = resolveDay(snap, id, c.today, offs);
      if (!d.employed || d.isDayOff) continue;
      const s = dc.toUtc(hhmmMs(d.startTime)).getTime();
      const t = at.getTime();
      if (t >= s + r.afterMinutes * MINUTE_MS && t < s + r.windowMinutes * MINUTE_MS) {
        cand.push({ userId: id, scheduleStart: new Date(s) });
      }
    }
    if (!cand.length) return [];
    const data = await loadDayData(
      cand.map((x) => x.userId),
      c.today,
      addDays(c.today, 1),
      c.tz,
    );
    return cand.filter(
      (x) => !data.bits.has(k(x.userId, c.today)) && !data.marks.has(k(x.userId, c.today)),
    );
  },

  /** 5.11.2: usta yoki kuryer «Keldim» bosmadi. */
  async fieldNotCheckedIn(
    at: Date,
  ): Promise<Array<{ userId: string; level: 'SELF' | 'ADMINS'; scheduleStart: Date }>> {
    const snap0 = await scheduleCache.get();
    const users = (await activeUsers(snap0, ['MASTER', 'COURIER'])).map((u) => u.id);
    const { c, snap, offs } = await todayContext(at, users);
    const r = (await getSetting('attendance.reminders')).fieldNotCheckedIn;
    const dc = dayClock(c.today, c.tz);
    const ins = await prisma.attendanceMark.findMany({
      where: { userId: { in: users }, date: dbDate(c.today), kind: 'IN', deletedAt: null },
      select: { userId: true },
    });
    const checked = new Set(ins.map((m) => m.userId));
    const out: Array<{ userId: string; level: 'SELF' | 'ADMINS'; scheduleStart: Date }> = [];
    const t = at.getTime();
    for (const id of users) {
      if (checked.has(id)) continue;
      const d = resolveDay(snap, id, c.today, offs);
      if (!d.employed || d.isDayOff) continue;
      const s = dc.toUtc(hhmmMs(d.startTime)).getTime();
      const scheduleStart = new Date(s);
      if (t >= s + r.selfAfterMinutes * MINUTE_MS)
        out.push({ userId: id, level: 'SELF', scheduleStart });
      if (t >= s + r.adminsAfterMinutes * MINUTE_MS && t < s + r.adminsWindowMinutes * MINUTE_MS) {
        out.push({ userId: id, level: 'ADMINS', scheduleStart });
      }
    }
    return out;
  },

  /** 5.11.3: ertalabki «🌅 Jamoa». */
  async teamDigest(date: string) {
    const users = (await trackedStaff(date.slice(0, 7))).filter((u) => u.isActive && !u.deleted);
    const ids = users.map((u) => u.id);
    const cells = await getTodayAttendance(ids, date);
    const snap = await scheduleCache.get();
    const offs = await loadDayOffs(snap, ids, date, addDays(date, 1));
    const arrived: Array<{
      userId: string;
      name: string;
      firstAt: Date;
      lateMinutes?: number;
      leftAt?: Date;
    }> = [];
    const notArrived: Array<{ userId: string; name: string; scheduleStart: string }> = [];
    const dayOff: Array<{ userId: string; name: string }> = [];
    for (const u of users) {
      const cell = cells.get(u.id)!;
      const d = resolveDay(snap, u.id, date, offs);
      if (cell.state === 'DAY_OFF') dayOff.push({ userId: u.id, name: u.name });
      else if (cell.firstAt) {
        arrived.push({
          userId: u.id,
          name: u.name,
          firstAt: cell.firstAt,
          ...(cell.lateMinutes ? { lateMinutes: cell.lateMinutes } : {}),
          ...(cell.leftAt ? { leftAt: cell.leftAt } : {}),
        });
      } else if (d.employed)
        notArrived.push({ userId: u.id, name: u.name, scheduleStart: d.startTime });
    }
    return { date, arrived, notArrived, dayOff };
  },
};

export type { Segment };
