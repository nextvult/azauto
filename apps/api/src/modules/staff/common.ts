import type { DayParams, Role } from '@azauto/shared';
import { isTrackedRole } from '@azauto/shared';
import { isUserActor, type ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { addDays, localDate, zonedParts, zonedTimeToUtc } from '../../lib/time.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';

/**
 * 5-modul umumiy yordamchilari: kompaniya vaqt zonasidagi kun va oy (5.2.1), oy oralig'i
 * tekshiruvi (5.10.1), davomat parametrlari.
 */

export const MINUTE_MS = 60_000;
export const DAY_MINUTES = 1440;

export interface Clock {
  tz: string;
  now: Date;
  today: string;
  /** Bugungi kun boshidan o'tgan ms. */
  nowMs: number;
}

export async function clock(now = new Date()): Promise<Clock> {
  const tz = await getCompanyTimezone();
  const today = localDate(now, tz);
  return { tz, now, today, nowMs: dayClock(today, tz).toWall(now) };
}

/** Mahalliy kun boshi (00:00) UTC lahza sifatida. */
export function dayStart(date: string, tz: string): Date {
  return zonedTimeToUtc(date, '00:00', tz);
}

const DAY_MS = 86_400_000;
const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Kun ichidagi **mahalliy soat** (devor soati) bo'yicha ms va UTC lahza o'rtasidagi o'girish.
 * Davomat hisobi (`computeDay`), faollik bitlari (`HH:mm` daqiqasi) va jadval (`HH:mm`) shu
 * o'lchovda. Yozgi vaqtga o'tadigan kunda (23 yoki 25 soatlik kun) `dayStart + ms` bir soatga
 * siljiydi, shuning uchun o'sha kunlar `Intl` orqali hisoblanadi. Boshqa kunlarda (va DST'siz
 * zonalarda, masalan `Asia/Tashkent`) oddiy qo'shish — natija avvalgidek.
 */
export interface DayClock {
  date: string;
  /** Mahalliy kun boshi (UTC ms). */
  base: number;
  /** UTC lahza → kun boshidan mahalliy soat bo'yicha ms. */
  toWall(at: Date): number;
  /** Kun boshidan mahalliy soat bo'yicha ms → UTC lahza. */
  toUtc(ms: number): Date;
}

export function dayClock(date: string, tz: string): DayClock {
  const base = dayStart(date, tz).getTime();
  const regular = dayStart(addDays(date, 1), tz).getTime() - base === DAY_MS;
  if (regular) {
    return { date, base, toWall: (at) => at.getTime() - base, toUtc: (ms) => new Date(base + ms) };
  }
  const dayUtc = Date.parse(`${date}T00:00:00Z`);
  return {
    date,
    base,
    toWall(at) {
      const p = zonedParts(at, tz);
      const days = (Date.UTC(p.year, p.month - 1, p.day) - dayUtc) / DAY_MS;
      const msPart = ((at.getTime() % 1000) + 1000) % 1000;
      return days * DAY_MS + ((p.hour * 60 + p.minute) * 60 + p.second) * 1000 + msPart;
    },
    toUtc(ms) {
      const days = Math.floor(ms / DAY_MS);
      const rest = ms - days * DAY_MS;
      const sec = Math.floor(rest / 1000);
      const hms = `${pad2(Math.floor(sec / 3600))}:${pad2(Math.floor(sec / 60) % 60)}:${pad2(sec % 60)}`;
      return new Date(zonedTimeToUtc(addDays(date, days), hms, tz).getTime() + (rest % 1000));
    },
  };
}

/** Mahalliy sana + `HH:mm` → UTC lahza (DST'ga to'g'ri). */
export const localTimeUtc = (date: string, hhmm: string, tz: string): Date =>
  zonedTimeToUtc(date, hhmm, tz);

/** Mahalliy sana + kun ichidagi daqiqa (0–1439) → UTC lahza (DST'ga to'g'ri). */
export const localMinuteUtc = (date: string, minute: number, tz: string): Date =>
  zonedTimeToUtc(date, `${pad2(Math.floor(minute / 60))}:${pad2(minute % 60)}`, tz);

/** Mahalliy kun ichidagi daqiqa (0–1439) va sana. */
export function localMinute(at: Date, tz: string): { date: string; minute: number } {
  const p = zonedParts(at, tz);
  return { date: localDate(at, tz), minute: p.hour * 60 + p.minute };
}

/** `HH:mm` → kun boshidan ms. */
export const hhmmMs = (t: string): number =>
  (Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))) * MINUTE_MS;
export const hhmmMinutes = (t: string): number =>
  Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** ISO hafta kuni (1 = dushanba … 7 = yakshanba) sana bo'yicha. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export const monthOf = (date: string): string => date.slice(0, 7);
export const monthFirstDay = (month: string): string => `${month}-01`;

export function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function monthDiff(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number) as [number, number];
  const [by, bm] = b.split('-').map(Number) as [number, number];
  return (ay - by) * 12 + (am - bm);
}

/** Oyning hamma kunlari (`YYYY-MM-DD`). */
export function monthDays(month: string): string[] {
  const out: string[] = [];
  const end = monthFirstDay(nextMonth(month));
  for (let d = monthFirstDay(month); d < end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Oy chegaralari UTC'da: `[from, to)`. */
export function monthRangeUtc(month: string, tz: string): { from: Date; to: Date } {
  return {
    from: dayStart(monthFirstDay(month), tz),
    to: dayStart(monthFirstDay(nextMonth(month)), tz),
  };
}

/** 5.10.1: joriy oydan 24 oy orqaga va 3 oy oldinga. Aks holda `400 PAYROLL_MONTH_INVALID`. */
export function assertMonthInRange(month: string, today: string): void {
  const d = monthDiff(month, monthOf(today));
  if (d < -24 || d > 3) throw new AppError('PAYROLL_MONTH_INVALID', { details: { month } });
}

/** Sana (`YYYY-MM-DD`) → `@db.Date` qiymati. */
export const dbDate = (date: string): Date => new Date(`${date}T00:00:00.000Z`);
/** `@db.Date` qiymati → `YYYY-MM-DD`. */
export const fromDbDate = (d: Date): string => d.toISOString().slice(0, 10);

export async function dayParams(): Promise<DayParams> {
  const [maxGapMinutes, lateGraceMinutes, undertimeGraceMinutes] = await Promise.all([
    getSetting('attendance.maxGapMinutes'),
    getSetting('attendance.lateGraceMinutes'),
    getSetting('attendance.undertimeGraceMinutes'),
  ]);
  return { maxGapMinutes, lateGraceMinutes, undertimeGraceMinutes };
}

export const isTracked = (role: Role): boolean => isTrackedRole(role);

/** Xodim o'zi yoki ruxsat egasi. Boshqasi → `403` (5.18). */
export function assertSelfOr(actor: ServiceActor, userId: string, adminPermission: string): void {
  if (!isUserActor(actor)) return;
  if (actor.userId === userId) return;
  if (actor.permissions.has(adminPermission as never)) return;
  throw new AppError('FORBIDDEN');
}

export function hasPerm(actor: ServiceActor, key: string): boolean {
  return !isUserActor(actor) || actor.permissions.has(key as never);
}
