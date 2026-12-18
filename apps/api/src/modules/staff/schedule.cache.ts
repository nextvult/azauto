import type { DayOffSource, Role } from '@azauto/shared';
import type { Redis } from 'ioredis';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { createRedis, redis } from '../../lib/redis.js';
import { addDays, localDate, zonedTimeToUtc } from '../../lib/time.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { dbDate, fromDbDate, hhmmMinutes, isoWeekday } from './common.js';

/**
 * Jadval keshi (5.5.4): hamma xodimlarning jadval versiyalari va bugundan −40 / +40 kunlik
 * `DayOff` qatorlari jarayon xotirasida. 60 soniya yashaydi; `schedule.changed`, `dayoff.changed`,
 * `user.*` va sozlama o'zgarganda Redis pub/sub orqali hamma API va worker nusxalarida darhol
 * tozalanadi (0.7.2 dagi usul). Natija: `isOnShift` bazaga bormaydi.
 */

export const SCHEDULE_TTL_MS = 60_000;
export const WINDOW_DAYS = 40;
export const INVALIDATE_CHANNEL = 'staff:schedule:invalidate';

export interface VersionRow {
  id: string;
  userId: string;
  validFrom: string;
  active: boolean;
  startTime: string;
  endTime: string;
  dailyNormMinutes: number | null;
  salaryUzs: string;
  weeklyDaysOff: number[];
  version: number;
  createdAt: Date;
}

export interface UserRow {
  id: string;
  name: string;
  role: Role;
  isActive: boolean;
  deleted: boolean;
}

export interface Snapshot {
  tz: string;
  today: string;
  windowFrom: string;
  windowTo: string;
  defaults: { start: string; end: string; lunchMinutes: number };
  users: Map<string, UserRow>;
  versions: Map<string, VersionRow[]>;
  /** `${userId}|${date}` → manba (faqat oyna ichida, bekor qilinmaganlar). */
  dayOffs: Map<string, DayOffSource>;
}

export type DayOffMap = Map<string, DayOffSource>;
export const dayOffKey = (userId: string, date: string) => `${userId}|${date}`;

export function toVersionRow(r: {
  id: string;
  userId: string;
  validFrom: Date;
  active: boolean;
  startTime: string;
  endTime: string;
  dailyNormMinutes: number | null;
  salaryUzs: { toString(): string };
  weeklyDaysOff: number[];
  version: number;
  createdAt: Date;
}): VersionRow {
  return {
    id: r.id,
    userId: r.userId,
    validFrom: fromDbDate(r.validFrom),
    active: r.active,
    startTime: r.startTime,
    endTime: r.endTime,
    dailyNormMinutes: r.dailyNormMinutes,
    salaryUzs: r.salaryUzs.toString(),
    weeklyDaysOff: r.weeklyDaysOff,
    version: r.version,
    createdAt: r.createdAt,
  };
}

async function loadSnapshot(): Promise<Snapshot> {
  const [tz, defaults] = await Promise.all([
    getCompanyTimezone(),
    getSetting('staff.defaultSchedule'),
  ]);
  const today = localDate(new Date(), tz);
  const windowFrom = addDays(today, -WINDOW_DAYS);
  const windowTo = addDays(today, WINDOW_DAYS + 1);
  const [users, versions, offs] = await Promise.all([
    prisma.user.findMany({
      select: { id: true, name: true, role: true, isActive: true, deletedAt: true },
    }),
    prisma.workScheduleVersion.findMany({ orderBy: [{ userId: 'asc' }, { validFrom: 'asc' }] }),
    prisma.dayOff.findMany({
      where: { cancelledAt: null, date: { gte: dbDate(windowFrom), lt: dbDate(windowTo) } },
      select: { userId: true, date: true, source: true },
    }),
  ]);
  const vmap = new Map<string, VersionRow[]>();
  for (const v of versions) {
    const list = vmap.get(v.userId) ?? [];
    list.push(toVersionRow(v));
    vmap.set(v.userId, list);
  }
  return {
    tz,
    today,
    windowFrom,
    windowTo,
    defaults,
    users: new Map(
      users.map((u) => [
        u.id,
        { id: u.id, name: u.name, role: u.role, isActive: u.isActive, deleted: !!u.deletedAt },
      ]),
    ),
    versions: vmap,
    dayOffs: new Map(offs.map((o) => [dayOffKey(o.userId, fromDbDate(o.date)), o.source])),
  };
}

export class ScheduleCache {
  private snap: Snapshot | null = null;
  private loadedAt = 0;
  private loading: Promise<Snapshot> | null = null;
  private generation = 0;
  private loadingGen = -1;
  private validUntil = 0;
  private subscriber: Redis | null = null;

  constructor(private readonly ttlMs = SCHEDULE_TTL_MS) {}

  async subscribe(): Promise<void> {
    if (this.subscriber) return;
    this.subscriber = createRedis();
    this.subscriber.on('message', (channel) => {
      if (channel === INVALIDATE_CHANNEL) this.invalidateLocal();
    });
    await this.subscriber.subscribe(INVALIDATE_CHANNEL);
  }

  async unsubscribe(): Promise<void> {
    const s = this.subscriber;
    this.subscriber = null;
    if (s) await s.quit().catch(() => s.disconnect());
  }

  invalidateLocal(): void {
    this.snap = null;
    this.loadedAt = 0;
    this.generation += 1;
  }

  async get(): Promise<Snapshot> {
    const fresh = this.snap && Date.now() - this.loadedAt < this.ttlMs;
    // Yarim tundan keyin oyna siljishi kerak (Intl'siz: keyingi mahalliy yarim tun oldindan hisoblangan).
    if (fresh && Date.now() < this.validUntil) return this.snap!;
    // Yuklanish paytida invalidatsiya bo'lsa, eski yuklanish natijasi berilmaydi: yangisi boshlanadi.
    if (!this.loading || this.loadingGen !== this.generation) {
      const gen = this.generation;
      this.loadingGen = gen;
      const p = loadSnapshot()
        .then((s) => {
          if (gen === this.generation) {
            this.snap = s;
            this.loadedAt = Date.now();
            this.validUntil = zonedTimeToUtc(addDays(s.today, 1), '00:00', s.tz).getTime();
          }
          return s;
        })
        .finally(() => {
          if (this.loading === p) this.loading = null;
        });
      this.loading = p;
    }
    return this.loading;
  }
}

export const scheduleCache = new ScheduleCache();

/** Hamma nusxalarda jadval keshini tozalash (o'zgarish commit bo'lgandan keyin). */
export async function invalidateSchedules(): Promise<void> {
  scheduleCache.invalidateLocal();
  try {
    await redis.publish(INVALIDATE_CHANNEL, '1');
  } catch (err) {
    logger.error({ err }, 'jadval keshi: publish xato');
  }
}

// --- Kun hisobi (sof funksiyalar) ---

export interface ResolvedDay {
  date: string;
  employed: boolean;
  isDayOff: boolean;
  dayOffSource: 'WEEKLY' | DayOffSource | null;
  startTime: string;
  endTime: string;
  dailyNormMinutes: number;
  /** Shu kungi amaldagi versiya (`validFrom ≤ D`), bo'lmasa `null`. */
  version: VersionRow | null;
}

/** Kun `D` uchun versiya = `validFrom ≤ D` bo'lgan eng oxirgisi (5.3.2). */
export function versionAt(list: VersionRow[] | undefined, date: string): VersionRow | null {
  if (!list) return null;
  let found: VersionRow | null = null;
  for (const v of list) {
    if (v.validFrom <= date) found = v;
    else break;
  }
  return found;
}

/** 5.3.3: «ishda emas» kunlarining ish vaqti va dam olishi eng yaqin faol versiyadan. */
function valuesVersion(list: VersionRow[] | undefined, date: string): VersionRow | null {
  if (!list?.length) return null;
  let before: VersionRow | null = null;
  for (const v of list) {
    if (v.validFrom > date) {
      if (before) return before;
      if (v.active) return v;
      continue;
    }
    if (v.active) before = v;
  }
  return before ?? list.at(-1) ?? null;
}

export function normMinutes(
  v: { startTime: string; endTime: string; dailyNormMinutes: number | null },
  lunchMinutes: number,
): number {
  if (v.dailyNormMinutes !== null) return v.dailyNormMinutes;
  return Math.max(0, hhmmMinutes(v.endTime) - hhmmMinutes(v.startTime) - lunchMinutes);
}

export function resolveDay(
  snap: Pick<Snapshot, 'users' | 'versions' | 'defaults'>,
  userId: string,
  date: string,
  dayOffs: DayOffMap,
): ResolvedDay {
  const list = snap.versions.get(userId);
  const v = versionAt(list, date);
  // «Ishda» — o'sha kungi versiya bo'yicha (5.3.3), joriy rol bo'yicha emas: operator admin bo'lsa
  // `syncEmployment` bugundan `active = false` yozadi, o'tgan oylar esa «ishda» bo'lib qoladi.
  // Versiyasi yo'q xodim (hech qachon kuzatilmagan rol) — «ishda emas».
  const user = snap.users.get(userId);
  const employed = !!user && !!v && v.active;
  const vals = v?.active ? v : valuesVersion(list, date);
  const base = vals ?? {
    startTime: snap.defaults.start,
    endTime: snap.defaults.end,
    dailyNormMinutes: null,
    weeklyDaysOff: [] as number[],
  };
  const weekly = base.weeklyDaysOff.includes(isoWeekday(date));
  const dated = dayOffs.get(dayOffKey(userId, date)) ?? null;
  return {
    date,
    employed,
    isDayOff: weekly || dated !== null,
    dayOffSource: weekly ? 'WEEKLY' : dated,
    startTime: base.startTime,
    endTime: base.endTime,
    dailyNormMinutes: normMinutes(base, snap.defaults.lunchMinutes),
    version: v,
  };
}

/** Oyna ichidagi sanalar keshdan, tashqarisi bazadan (bitta so'rov). */
export async function loadDayOffs(
  snap: Snapshot,
  userIds: string[],
  from: string,
  to: string,
): Promise<DayOffMap> {
  if (from >= snap.windowFrom && to <= snap.windowTo) return snap.dayOffs;
  if (!userIds.length) return new Map();
  const rows = await prisma.dayOff.findMany({
    where: {
      userId: { in: userIds },
      cancelledAt: null,
      date: { gte: dbDate(from), lt: dbDate(to) },
    },
    select: { userId: true, date: true, source: true },
  });
  return new Map(rows.map((o) => [dayOffKey(o.userId, fromDbDate(o.date)), o.source]));
}
