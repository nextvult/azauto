import {
  isTrackedRole,
  type DayOffSource,
  type Role,
  type SchedulePutBody,
  type Segment,
} from '@azauto/shared';
import { isUserActor, metaOfAny, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { advisoryLock, isUniqueViolation, prisma, withTx, type Tx } from '../../lib/prisma.js';
import type { ShiftProvider } from '../../lib/shift.js';
import { addDays, localDate } from '../../lib/time.js';
import { writeAudit } from '../audit/audit.service.js';
import { money } from '../sales/money.js';
import { getSetting } from '../settings/settings.service.js';
import {
  clock,
  dayClock,
  dbDate,
  fromDbDate,
  hasPerm,
  hhmmMs,
  localMinute,
  monthDays,
  monthFirstDay,
  nextMonth,
  MINUTE_MS,
} from './common.js';
import { bumpUser } from './payroll.cache.js';
import {
  dayOffKey,
  invalidateSchedules,
  loadDayOffs,
  normMinutes,
  resolveDay,
  scheduleCache,
  toVersionRow,
  versionAt,
  type Snapshot,
  type UserRow,
  type VersionRow,
} from './schedule.cache.js';
import { later, publish, scheduleRooms, socketLater } from './staff.events.js';

/**
 * Ish jadvali, smena va dam olish kunlari (5.3–5.5). Smena funksiyalari `staffShiftProvider`
 * sifatida `lib/shift` ga ulanadi (S.2.6).
 */

type Opts = { tx?: Tx };

// --- Smena va ish kuni (5.5) ---

export interface WorkDay {
  date: string;
  employed: boolean;
  isDayOff: boolean;
  dayOffSource: 'WEEKLY' | DayOffSource | null;
  start: Date;
  end: Date;
  dailyNormMinutes: number;
}

function onShiftIn(
  snap: Snapshot,
  userId: string,
  local: { date: string; minute: number },
  offs: Map<string, DayOffSource>,
) {
  const u = snap.users.get(userId);
  if (!u || !u.isActive || u.deleted || !isTrackedRole(u.role)) return false;
  const d = resolveDay(snap, userId, local.date, offs);
  if (!d.employed || d.isDayOff) return false;
  const t = local.minute * MINUTE_MS;
  return hhmmMs(d.startTime) <= t && t < hhmmMs(d.endTime);
}

async function offsFor(snap: Snapshot, userIds: string[], date: string) {
  return loadDayOffs(snap, userIds, date, addDays(date, 1));
}

/** `isOnShift(userId, at)` (5.5.2). Issiq keshda bazaga bormaydi. */
export async function isOnShift(userId: string, at: Date = new Date()): Promise<boolean> {
  const snap = await scheduleCache.get();
  const local = localMinute(at, snap.tz);
  const offs = await offsFor(snap, [userId], local.date);
  return onShiftIn(snap, userId, local, offs);
}

/** Mahalliy sana va daqiqa bir marta hisoblanadi (Intl qimmat), keyin har xodim uchun xotirada. */
export async function filterOnShift(userIds: string[], at: Date = new Date()): Promise<string[]> {
  if (!userIds.length) return [];
  const snap = await scheduleCache.get();
  const local = localMinute(at, snap.tz);
  const offs = await offsFor(snap, userIds, local.date);
  return userIds.filter((id) => onShiftIn(snap, id, local, offs));
}

/** Bugundan boshlab keyingi `limit` ta dam olish kuni (haftalik va sanalar birga). */
export async function getUpcomingDaysOff(
  userIds: string[],
  limit = 4,
): Promise<Record<string, string[]>> {
  const snap = await scheduleCache.get();
  const out: Record<string, string[]> = {};
  for (const id of userIds) {
    const list: string[] = [];
    for (let d = snap.today; d < snap.windowTo && list.length < limit; d = addDays(d, 1)) {
      if (resolveDay(snap, id, d, snap.dayOffs).isDayOff) list.push(d);
    }
    out[id] = list;
  }
  return out;
}

export const staffShiftProvider: ShiftProvider = { isOnShift, filterOnShift, getUpcomingDaysOff };

/** `getWorkDay(userId, date)` (5.5.1, S.3.6). */
export async function getWorkDay(userId: string, date: string): Promise<WorkDay> {
  const snap = await scheduleCache.get();
  const offs = await offsFor(snap, [userId], date);
  const d = resolveDay(snap, userId, date, offs);
  // Mahalliy sana + `HH:mm` + zona → UTC (yozgi vaqtga o'tish kunida ham to'g'ri).
  const dc = dayClock(date, snap.tz);
  return {
    date,
    employed: d.employed,
    isDayOff: d.isDayOff,
    dayOffSource: d.dayOffSource,
    start: dc.toUtc(hhmmMs(d.startTime)),
    end: dc.toUtc(hhmmMs(d.endTime)),
    dailyNormMinutes: d.dailyNormMinutes,
  };
}

// --- Ro'yxat (5.2.4) ---

const SEGMENT_ROLES: Record<Segment, Role[]> = {
  RETAIL: ['OPERATOR', 'MASTER', 'COURIER'],
  WHOLESALE: ['WHOLESALE_MANAGER', 'MASTER', 'COURIER'],
};

/** Tanlangan oyda kamida bir kun ishda bo'lganmi (5.2.4, 5.3.3). */
function employedInMonth(list: VersionRow[] | undefined, month: string): boolean {
  if (!list?.length) return false;
  const from = monthFirstDay(month);
  const to = monthFirstDay(nextMonth(month));
  if (versionAt(list, from)?.active) return true;
  return list.some((v) => v.validFrom > from && v.validFrom < to && v.active);
}

/**
 * Xodimlar ro'yxati (5.2.4): segment roli + usta va kuryer, `staff.hiddenUserIds` siz; faol
 * xodimlar va tanlangan oyda ishda bo'lganlar.
 */
export async function roster(segment: Segment, month?: string): Promise<UserRow[]> {
  const [snap, hidden] = await Promise.all([
    scheduleCache.get(),
    getSetting('staff.hiddenUserIds'),
  ]);
  const m = month ?? snap.today.slice(0, 7);
  const roles = SEGMENT_ROLES[segment];
  const hide = new Set(hidden);
  return [...snap.users.values()]
    .filter(
      (u) =>
        roles.includes(u.role) &&
        !hide.has(u.id) &&
        ((u.isActive && !u.deleted) || employedInMonth(snap.versions.get(u.id), m)),
    )
    .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
}

/** Kuzatiladigan hamma xodimlar (ikkala segment), yashirilganlarsiz. */
export async function trackedStaff(month?: string): Promise<UserRow[]> {
  const [a, b] = await Promise.all([roster('RETAIL', month), roster('WHOLESALE', month)]);
  const seen = new Map<string, UserRow>();
  for (const u of [...a, ...b]) seen.set(u.id, u);
  return [...seen.values()].sort((x, y) => x.name.localeCompare(y.name));
}

// --- Jadval API (5.3, 5.18) ---

const canSeeSalary = (actor: ServiceActor, userId: string) =>
  hasPerm(actor, 'schedule.manage') || (isUserActor(actor) && actor.userId === userId);

function scheduleView(
  v: VersionRow | null,
  defaults: Snapshot['defaults'],
  withSalary: boolean,
  version: number,
) {
  const base = v ?? {
    validFrom: null,
    active: false,
    startTime: defaults.start,
    endTime: defaults.end,
    dailyNormMinutes: null,
    salaryUzs: '0',
    weeklyDaysOff: [] as number[],
  };
  return {
    validFrom: base.validFrom,
    active: base.active,
    startTime: base.startTime,
    endTime: base.endTime,
    dailyNormMinutes: base.dailyNormMinutes,
    effectiveNormMinutes: normMinutes(base, defaults.lunchMinutes),
    weeklyDaysOff: base.weeklyDaysOff,
    ...(withSalary ? { salaryUzs: money(base.salaryUzs) } : {}),
    version,
  };
}

const maxVersion = (list: VersionRow[] | undefined) =>
  (list ?? []).reduce((m, v) => Math.max(m, v.version), 0);

/** `GET /schedules` — joriy segment ro'yxati, bugungi holat, keyingi 4 dam olish kuni. */
export async function listSchedules(actor: ServiceActor & { segment?: Segment }) {
  const segment = isUserActor(actor) ? actor.segment : 'RETAIL';
  const users = await roster(segment);
  const snap = await scheduleCache.get();
  const ids = users.map((u) => u.id);
  const [onShift, upcoming] = await Promise.all([filterOnShift(ids), getUpcomingDaysOff(ids, 4)]);
  const on = new Set(onShift);
  return {
    items: users.map((u) => {
      const list = snap.versions.get(u.id);
      const cur = versionAt(list, snap.today) ?? list?.[0] ?? null;
      const today = resolveDay(snap, u.id, snap.today, snap.dayOffs);
      return {
        userId: u.id,
        name: u.name,
        role: u.role,
        schedule: scheduleView(cur, snap.defaults, canSeeSalary(actor, u.id), maxVersion(list)),
        today: {
          employed: today.employed,
          isDayOff: today.isDayOff,
          dayOffSource: today.dayOffSource,
          onShiftNow: on.has(u.id),
        },
        upcomingDaysOff: upcoming[u.id] ?? [],
      };
    }),
  };
}

/** `GET /schedules/:userId` — joriy versiya; admin uchun versiyalar tarixi. */
export async function getSchedule(userId: string, actor: ServiceActor) {
  const snap = await scheduleCache.get();
  const user = snap.users.get(userId);
  if (!user || !isTrackedRole(user.role)) throw new AppError('SCHEDULE_USER_INVALID');
  const list = snap.versions.get(userId);
  const cur = versionAt(list, snap.today) ?? list?.[0] ?? null;
  const salary = canSeeSalary(actor, userId);
  return {
    userId,
    name: user.name,
    role: user.role,
    current: scheduleView(cur, snap.defaults, salary, maxVersion(list)),
    ...(hasPerm(actor, 'schedule.manage')
      ? {
          versions: [...(list ?? [])].reverse().map((v) => ({
            id: v.id,
            ...scheduleView(v, snap.defaults, true, v.version),
            createdAt: v.createdAt,
          })),
        }
      : {}),
  };
}

/** `PUT /schedules/:userId` (5.3.4): har saqlash yangi versiya; shu sanali versiya almashtiriladi. */
export async function putSchedule(
  userId: string,
  body: SchedulePutBody,
  actor: ServiceActor,
  opts: Opts = {},
) {
  if (body.startTime >= body.endTime) throw new AppError('SCHEDULE_INVALID');
  const c = await clock();
  const validFrom = body.validFrom ?? c.today;
  const result = await withTx(opts.tx, async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!user || !isTrackedRole(user.role)) throw new AppError('SCHEDULE_USER_INVALID');
    await advisoryLock(tx, `schedule:${userId}`);
    const rows = (
      await tx.workScheduleVersion.findMany({ where: { userId }, orderBy: { validFrom: 'asc' } })
    ).map(toVersionRow);
    const current = maxVersion(rows);
    if (body.version !== current) {
      throw new AppError('CONFLICT', { details: { version: current } });
    }
    const inEffect = versionAt(rows, validFrom);
    const data = {
      active: inEffect?.active ?? true,
      startTime: body.startTime,
      endTime: body.endTime,
      dailyNormMinutes: body.dailyNormMinutes,
      salaryUzs: body.salaryUzs,
      weeklyDaysOff: [...body.weeklyDaysOff].sort((a, b) => a - b),
      createdById: metaOfAny(actor).actorId,
      version: current + 1,
    };
    const saved = await tx.workScheduleVersion.upsert({
      where: { userId_validFrom: { userId, validFrom: dbDate(validFrom) } },
      create: { userId, validFrom: dbDate(validFrom), ...data },
      update: data,
    });
    await writeAudit(tx, metaOfAny(actor), {
      action: 'schedule.update',
      entityType: 'WorkScheduleVersion',
      entityId: saved.id,
      before: inEffect
        ? {
            validFrom: inEffect.validFrom,
            startTime: inEffect.startTime,
            endTime: inEffect.endTime,
            dailyNormMinutes: inEffect.dailyNormMinutes,
            salaryUzs: inEffect.salaryUzs,
            weeklyDaysOff: inEffect.weeklyDaysOff,
          }
        : null,
      after: { ...data, validFrom, userId },
    });
    await publish(tx, 'schedule.changed', { userId, validFrom });
    afterSchedule(tx, userId, validFrom.slice(0, 7));
    return saved;
  });
  return { ...toVersionRow(result), salaryUzs: money(result.salaryUzs) };
}

function afterSchedule(tx: Tx | undefined, userId: string, month: string): void {
  later(tx, async () => {
    await invalidateSchedules();
    await bumpUser(userId, month);
  });
  socketLater(tx, scheduleRooms, 'schedule.changed', { userId });
}

/**
 * 5.3.3: xodim yaratilganda birinchi versiya, faolsizlantirilsa yoki o'chirilsa `active = false`,
 * qayta yoqilsa oxirgi faol versiya qiymatlari bilan `active = true`. Hodisa payloadiga emas,
 * xodimning joriy holatiga qaraydi: qayta urinish va tartib almashishi natijani buzmaydi.
 *
 * Rol o'zgarishi (5.19.2: `user.updated` `role`) ham shu qoida bilan: kuzatiladigan roldan
 * chiqsa — bugundan `active = false`; kuzatilmaydigan roldan (masalan `ADMIN`) kuzatiladiganga
 * o'tsa — birinchi versiya **bugundan** (`validFrom = bugun`), yaratilgan kundan emas: aks holda
 * admin bo'lib ishlagan o'tgan kunlar «kelmagan» bo'lib chiqardi. Yaratilgan kun faqat xodim
 * kuzatiladigan rol bilan yaratilgan bo'lsa olinadi (`createdRole` — `user.created` payloadidan).
 */
export async function syncEmployment(
  userId: string,
  o: { createdRole?: Role } = {},
): Promise<void> {
  const [defaults, c] = await Promise.all([getSetting('staff.defaultSchedule'), clock()]);
  let changedFrom: string | null = null;
  await withTx(undefined, async (tx) => {
    await advisoryLock(tx, `schedule:${userId}`);
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { role: true, isActive: true, deletedAt: true, createdAt: true },
    });
    if (!user) return;
    const tracked = isTrackedRole(user.role);
    const desired = tracked && user.isActive && !user.deletedAt;
    const rows = (
      await tx.workScheduleVersion.findMany({ where: { userId }, orderBy: { validFrom: 'asc' } })
    ).map(toVersionRow);
    if (!rows.length) {
      if (!tracked) return;
      const createdTracked = o.createdRole !== undefined && isTrackedRole(o.createdRole);
      const createdDay = localDate(user.createdAt, c.tz);
      const validFrom = createdTracked && createdDay < c.today ? createdDay : c.today;
      await tx.workScheduleVersion.create({
        data: {
          userId,
          validFrom: dbDate(validFrom),
          active: desired,
          startTime: defaults.start,
          endTime: defaults.end,
          version: 1,
        },
      });
      changedFrom = validFrom;
    } else {
      const cur = versionAt(rows, c.today);
      if (!cur || cur.active === desired) return;
      const lastActive = [...rows].reverse().find((v) => v.active) ?? cur;
      const src = desired ? lastActive : cur;
      const data = {
        active: desired,
        startTime: src.startTime,
        endTime: src.endTime,
        dailyNormMinutes: src.dailyNormMinutes,
        salaryUzs: src.salaryUzs,
        weeklyDaysOff: src.weeklyDaysOff,
        version: maxVersion(rows) + 1,
      };
      await tx.workScheduleVersion.upsert({
        where: { userId_validFrom: { userId, validFrom: dbDate(c.today) } },
        create: { userId, validFrom: dbDate(c.today), ...data },
        update: data,
      });
      changedFrom = c.today;
    }
    await publish(tx, 'schedule.changed', { userId, validFrom: changedFrom });
    afterSchedule(tx, userId, changedFrom.slice(0, 7));
  });
  // Ism, rol, faollik keshda ham yangilansin (o'zgarish bo'lmasa ham).
  await invalidateSchedules();
}

// --- Dam olish kunlari (5.4) ---

export interface DayOffView {
  id: string;
  userId: string;
  date: string;
  source: DayOffSource;
  createdById: string | null;
  createdAt: Date;
}

const dayOffView = (d: {
  id: string;
  userId: string;
  date: Date;
  source: DayOffSource;
  createdById: string | null;
  createdAt: Date;
}): DayOffView => ({
  id: d.id,
  userId: d.userId,
  date: fromDbDate(d.date),
  source: d.source,
  createdById: d.createdById,
  createdAt: d.createdAt,
});

/** 5.4.3: xodimning o'zi tanlay oladigan oraliq `[from, to]` (rolga qarab). */
async function selfRange(role: Role, today: string): Promise<{ from: string; to: string }> {
  const horizon = await getSetting('staff.dayOffHorizonDays');
  if (role === 'MASTER' || role === 'COURIER') {
    return { from: today, to: addDays(today, horizon - 1) };
  }
  return { from: addDays(today, 1), to: addDays(today, horizon) };
}

async function dayOffTarget(userId: string, actor: ServiceActor) {
  const isAdmin = hasPerm(actor, 'schedule.manage');
  const self = isUserActor(actor) && actor.userId === userId;
  if (!isAdmin && !(self && hasPerm(actor, 'attendance.self'))) throw new AppError('FORBIDDEN');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!user || !isTrackedRole(user.role)) throw new AppError('SCHEDULE_USER_INVALID');
  return { isAdmin, role: user.role };
}

async function assertDateAllowed(isAdmin: boolean, role: Role, date: string): Promise<void> {
  if (isAdmin) return;
  const c = await clock();
  const r = await selfRange(role, c.today);
  if (date < r.from || date > r.to) {
    throw new AppError('DAY_OFF_DATE_INVALID', { details: { from: r.from, to: r.to } });
  }
}

/** `listDayOffOptions(userId, actor)` (S.3.6): 5.4.3 bo'yicha tanlanadigan sanalar. */
export async function listDayOffOptions(userId: string, actor: ServiceActor): Promise<string[]> {
  const { role } = await dayOffTarget(userId, actor);
  const c = await clock();
  const r = await selfRange(role, c.today);
  const snap = await scheduleCache.get();
  const out: string[] = [];
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) {
    if (resolveDay(snap, userId, d, new Map()).dayOffSource !== 'WEEKLY') out.push(d);
  }
  return out;
}

export async function setDayOffEx(
  input: { userId: string; date: string; source: DayOffSource },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<{ dayOff: DayOffView; created: boolean }> {
  const { isAdmin, role } = await dayOffTarget(input.userId, actor);
  if (input.source === 'ADMIN' && !isAdmin) throw new AppError('FORBIDDEN');
  await assertDateAllowed(isAdmin, role, input.date);
  const find = (db: Tx | typeof prisma) =>
    db.dayOff.findFirst({
      where: { userId: input.userId, date: dbDate(input.date), cancelledAt: null },
    });
  const existing = await find(opts.tx ?? prisma);
  if (existing) return { dayOff: dayOffView(existing), created: false };
  try {
    return await withTx(opts.tx, async (tx) => {
      const row = await tx.dayOff.create({
        data: {
          userId: input.userId,
          date: dbDate(input.date),
          source: input.source,
          createdById: metaOfAny(actor).actorId,
        },
      });
      if (input.source === 'ADMIN') {
        await writeAudit(tx, metaOfAny(actor), {
          action: 'dayoff.set',
          entityType: 'DayOff',
          entityId: row.id,
          after: { userId: input.userId, date: input.date, source: input.source },
        });
      }
      await publish(tx, 'dayoff.changed', {
        userId: input.userId,
        date: input.date,
        action: 'SET',
        source: input.source,
      });
      afterDayOff(tx, input.userId, input.date, 'SET');
      return { dayOff: dayOffView(row), created: true };
    });
  } catch (err) {
    // Bir vaqtda ikki so'rov: noyob indeks (5.4.2) — mavjud qator qaytadi.
    if (isUniqueViolation(err) && !opts.tx) {
      const again = await find(prisma);
      if (again) return { dayOff: dayOffView(again), created: false };
    }
    throw err;
  }
}

function afterDayOff(tx: Tx | undefined, userId: string, date: string, action: 'SET' | 'CANCEL') {
  later(tx, async () => {
    await invalidateSchedules();
    await bumpUser(userId, date.slice(0, 7));
  });
  socketLater(tx, scheduleRooms, 'dayoff.changed', { userId, date, action });
}

/** `setDayOff` (S.3.6). Shu sanaga faol qator bo'lsa mavjudi qaytadi. */
export async function setDayOff(
  input: { userId: string; date: string; source: DayOffSource },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<DayOffView> {
  return (await setDayOffEx(input, actor, opts)).dayOff;
}

/** `cancelDayOff` (S.3.6): `cancelledAt` yoziladi, qator o'chirilmaydi. */
export async function cancelDayOff(
  input: { userId: string; date: string },
  actor: ServiceActor,
  opts: Opts = {},
): Promise<void> {
  const { isAdmin, role } = await dayOffTarget(input.userId, actor);
  await assertDateAllowed(isAdmin, role, input.date);
  await withTx(opts.tx, async (tx) => {
    const row = await tx.dayOff.findFirst({
      where: { userId: input.userId, date: dbDate(input.date), cancelledAt: null },
    });
    if (!row) throw new AppError('DAY_OFF_NOT_FOUND');
    const meta = metaOfAny(actor);
    const res = await tx.dayOff.updateMany({
      where: { id: row.id, cancelledAt: null },
      data: { cancelledAt: new Date(), cancelledById: meta.actorId },
    });
    if (res.count !== 1) throw new AppError('DAY_OFF_NOT_FOUND');
    const self = isUserActor(actor) && actor.userId === input.userId;
    if (!self) {
      await writeAudit(tx, meta, {
        action: 'dayoff.cancel',
        entityType: 'DayOff',
        entityId: row.id,
        before: { userId: input.userId, date: input.date, source: row.source },
      });
    }
    await publish(tx, 'dayoff.changed', {
      userId: input.userId,
      date: input.date,
      action: 'CANCEL',
      source: row.source,
    });
    afterDayOff(tx, input.userId, input.date, 'CANCEL');
  });
}

export async function cancelDayOffById(id: string, actor: ServiceActor): Promise<void> {
  const row = await prisma.dayOff.findUnique({ where: { id } });
  if (!row || row.cancelledAt) throw new AppError('DAY_OFF_NOT_FOUND');
  await cancelDayOff({ userId: row.userId, date: fromDbDate(row.date) }, actor);
}

/** `GET /days-off` — haftalik va sanalar birga (5.18). */
export async function listDaysOff(
  q: { userId?: string | undefined; from?: string | undefined; to?: string | undefined },
  actor: ServiceActor & { segment?: Segment },
) {
  const c = await clock();
  const from = q.from ?? c.today;
  const to = q.to ?? addDays(from, 30);
  if (to < from) throw validationError({ to: ['RANGE_INVALID'] });
  if (addDays(from, 400) < to) throw validationError({ to: ['RANGE_TOO_LONG'] });
  const snap = await scheduleCache.get();
  const users = q.userId
    ? [q.userId]
    : (await roster(isUserActor(actor) ? actor.segment : 'RETAIL')).map((u) => u.id);
  const rows = await prisma.dayOff.findMany({
    where: {
      userId: { in: users },
      cancelledAt: null,
      date: { gte: dbDate(from), lte: dbDate(to) },
    },
    orderBy: [{ date: 'asc' }],
  });
  const byKey = new Map(rows.map((r) => [dayOffKey(r.userId, fromDbDate(r.date)), r]));
  const offs = new Map(rows.map((r) => [dayOffKey(r.userId, fromDbDate(r.date)), r.source]));
  const items: Array<{ userId: string; date: string; source: string; id: string | null }> = [];
  for (const id of users) {
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const r = resolveDay(snap, id, d, offs);
      if (!r.isDayOff) continue;
      const row = byKey.get(dayOffKey(id, d));
      items.push({ userId: id, date: d, source: r.dayOffSource!, id: row?.id ?? null });
      if (r.dayOffSource === 'WEEKLY' && row) {
        items.push({ userId: id, date: d, source: row.source, id: row.id });
      }
    }
  }
  return { items };
}

// --- Oylik va davomat uchun ichki yordamchilar ---

/** Oyning hamma kunlari bo'yicha hal qilingan kunlar (jadval keshidan, dam olishlar bitta so'rov). */
export async function resolveMonth(userIds: string[], month: string) {
  const snap = await scheduleCache.get();
  const days = monthDays(month);
  const offs = await loadDayOffs(snap, userIds, days[0]!, addDays(days.at(-1)!, 1));
  return { snap, days, offs };
}
