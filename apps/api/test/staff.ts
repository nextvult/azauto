import type { ActivityKind, DeviceType, Role, ZoneReason } from '@azauto/shared';
import supertest from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { registerStaffPort, resetPayrollSources, resetStaffPort } from '../src/lib/staff.js';
import { addDays, localDate, zonedTimeToUtc } from '../src/lib/time.js';
import { recordActivity, resetActivityLru } from '../src/modules/staff/activity.js';
import { getTodayAttendance } from '../src/modules/staff/attendance.service.js';
import { scheduleCache } from '../src/modules/staff/schedule.cache.js';
import { registerStaff } from '../src/modules/staff/staff.listeners.js';
import { staffShiftProvider } from '../src/modules/staff/schedule.service.js';
import { registerShiftProvider } from '../src/lib/shift.js';
import { updateSettings } from '../src/modules/settings/settings.service.js';
import { createUser, DEFAULT_PASSWORD, refreshCookieOf } from './helpers.js';

/** 5-modul testlari uchun yordamchilar. */

export const TZ = 'Asia/Tashkent';

/** `X-Forwarded-For` ishonchli ilova: so'rov IP'sini testda berish uchun. */
export const proxyApp = createApp();
proxyApp.set('trust proxy', true);
export const papi = () => supertest(proxyApp);

/** Har test boshida: xotiradagi jadval keshi va LRU tozalanadi (baza har testda bo'shatiladi). */
export function resetStaff(): void {
  registerStaff();
  registerShiftProvider(staffShiftProvider);
  registerStaffPort({ getTodayAttendance, recordActivity });
  scheduleCache.invalidateLocal();
  resetActivityLru();
  resetPayrollSources();
}

export { resetStaffPort };

export const todayLocal = () => localDate(new Date(), TZ);
export const dayOffset = (n: number) => addDays(todayLocal(), n);
/** Mahalliy sana va vaqt → UTC lahza. */
export const at = (date: string, time: string) => zonedTimeToUtc(date, time, TZ);

export interface ScheduleOpts {
  validFrom?: string;
  start?: string;
  end?: string;
  norm?: number | null;
  salaryUzs?: string;
  weeklyDaysOff?: number[];
  active?: boolean;
}

/** Jadval versiyasi to'g'ridan-to'g'ri bazaga (hodisasiz). */
export async function schedule(userId: string, o: ScheduleOpts = {}) {
  const r = await prisma.workScheduleVersion.create({
    data: {
      userId,
      validFrom: new Date(`${o.validFrom ?? '2026-01-01'}T00:00:00Z`),
      active: o.active ?? true,
      startTime: o.start ?? '09:00',
      endTime: o.end ?? '19:00',
      dailyNormMinutes: o.norm ?? null,
      salaryUzs: o.salaryUzs ?? '0',
      weeklyDaysOff: o.weeklyDaysOff ?? [],
      version: 1,
    },
  });
  scheduleCache.invalidateLocal();
  return r;
}

/** Kuzatiladigan xodim + jadval. */
export async function staffUser(role: Role = 'OPERATOR', o: ScheduleOpts & { name?: string } = {}) {
  const u = await createUser({ role, ...(o.name ? { name: o.name } : {}) });
  await schedule(u.id, o);
  return u;
}

/** Login (qurilma turi bilan). */
export async function loginAs(
  loginName: string,
  deviceType: DeviceType = 'WEB',
  ip?: string,
): Promise<{ accessToken: string; cookie: string; userId: string }> {
  let req = papi().post('/api/v1/auth/login');
  if (ip) req = req.set('X-Forwarded-For', ip);
  const res = await req.send({ login: loginName, password: DEFAULT_PASSWORD, deviceType });
  if (res.status !== 200) throw new Error(`login: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    accessToken: res.body.accessToken as string,
    cookie: refreshCookieOf(res)!,
    userId: res.body.user.id as string,
  };
}

export async function staffLogin(
  role: Role = 'OPERATOR',
  o: ScheduleOpts = {},
  device: DeviceType = 'WEB',
) {
  const user = await staffUser(role, o);
  const s = await loginAs(user.login, device);
  return { user, ...s };
}

/** Daqiqalar ro'yxatidan 1440 bitli satr. */
export function bits(minutes: Iterable<number>): string {
  const a = Array.from({ length: 1440 }, () => '0');
  for (const m of minutes) a[m] = '1';
  return a.join('');
}

/** `HH:mm` → kun ichidagi daqiqa. */
export const mm = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** `[from, to]` (ikkalasi ham kiradi) daqiqalar. */
export function range(from: string, to: string): number[] {
  const out: number[] = [];
  for (let i = mm(from); i <= mm(to); i++) out.push(i);
  return out;
}

/** `ActivityBucket` qatori to'g'ridan-to'g'ri (flush'siz). */
export async function activity(
  userId: string,
  date: string,
  minutes: Iterable<number>,
  o: {
    kind?: ActivityKind;
    sourceKey?: string;
    inZone?: boolean | null;
    zoneReason?: ZoneReason | null;
    deviceType?: DeviceType | null;
  } = {},
) {
  const kind = o.kind ?? 'REQUEST';
  const inZone =
    o.inZone === undefined ? (kind === 'MESSAGE' || kind === 'CALL' ? null : true) : o.inZone;
  const reason =
    o.zoneReason === undefined
      ? inZone
        ? kind === 'GPS'
          ? 'GPS'
          : 'CONFIGURED_NETWORK'
        : null
      : o.zoneReason;
  await prisma.$executeRaw`
    INSERT INTO "ActivityBucket" ("userId", date, kind, "sourceKey", "deviceType", minutes, "inZone", "zoneReason", "updatedAt")
    VALUES (${userId}::uuid, ${date}::date, ${kind}::"ActivityKind", ${o.sourceKey ?? (kind === 'REQUEST' ? '1.2.3.4' : kind.toLowerCase())},
      ${o.deviceType ?? null}::"DeviceType", ${bits(minutes)}::bit(1440), ${inZone}, ${reason}::"ZoneReason", now())`;
}

/** Belgi to'g'ridan-to'g'ri. */
export async function mark(
  userId: string,
  date: string,
  time: string,
  kind: 'IN' | 'OUT',
  method:
    | 'AUTO_NETWORK'
    | 'MANUAL_NETWORK'
    | 'ADMIN'
    | 'AUTO_CLOSE'
    | 'AUTO_ANY'
    | 'BOT_GPS' = 'MANUAL_NETWORK',
  deletedAt: Date | null = null,
) {
  return prisma.attendanceMark.create({
    data: {
      userId,
      date: new Date(`${date}T00:00:00Z`),
      at: at(date, time),
      kind,
      method,
      deletedAt,
    },
  });
}

/** Sozlamalarni yozish (GLOBAL). */
export async function setSettings(items: Record<string, unknown>) {
  await updateSettings(
    Object.entries(items).map(([key, value]) => ({ key, value, scope: 'GLOBAL' as const })),
    { actorId: null },
  );
  scheduleCache.invalidateLocal();
}
