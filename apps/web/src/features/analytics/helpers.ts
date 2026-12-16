import type { Locale } from '@azauto/shared';
import type { TFunction } from 'i18next';
import { formatNumber } from '@/lib/format';
import { DEMO_TODAY, type Localized } from './demo';

export function pick(text: Localized, locale: Locale): string {
  return locale === 'ru' ? text.ru : text.uz;
}

/** Butun son — guruhlab (`147 626 000`). */
export function num(n: number, locale: Locale): string {
  return formatNumber(n, locale);
}

/** Bir xonali kasr (`8,7`, `13,6`); butun bo'lsa kasrsiz (`10`). */
export function dec1(n: number, locale: Locale): string {
  return formatNumber(Math.round(n * 10) / 10, locale);
}

/** Majburiy bir xonali kasr (`9,0`, `13,6`) — grafik belgilarida. */
export function fixed1(n: number): string {
  return n.toFixed(1).replace('.', ',');
}

export type Period = 'today' | 'week' | 'month';
export const PERIODS: readonly Period[] = ['today', 'week', 'month'];

const DAY_MS = 86_400_000;

function parseDay(v: string): Date {
  return new Date(`${v}T00:00:00Z`);
}
function toDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Davr tugmasi → sanalar oralig'i (`today` — namunadagi «bugun»). */
export function periodRange(today: string, period: Period): { from: string; to: string } {
  const end = parseDay(today);
  if (period === 'today') return { from: today, to: today };
  if (period === 'week') return { from: toDay(new Date(end.getTime() - 6 * DAY_MS)), to: today };
  return { from: `${today.slice(0, 8)}01`, to: today };
}

/** Eng uzun oraliq (kun): bir yildan oshmaydi. */
export const MAX_RANGE_DAYS = 366;

/** To'liq sana (`YYYY-MM-DD`, yil 2000–2099, haqiqiy kun). Yozilayotgan yarim yil (`0202`) — yo'q. */
function isDay(v: string): boolean {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(v)) return false;
  const d = parseDay(v);
  return !Number.isNaN(d.getTime()) && toDay(d) === v;
}

export function isValidRange(from: string, to: string): boolean {
  if (!isDay(from) || !isDay(to) || from > to) return false;
  return (parseDay(to).getTime() - parseDay(from).getTime()) / DAY_MS < MAX_RANGE_DAYS;
}

function monthName(t: TFunction, monthIdx: number): string {
  return t('range.months').split(',')[monthIdx] ?? '';
}

/** «1–15 dekabr», «15-dekabr», «28-noyabr – 3-dekabr»; boshqa yil bo'lsa oxirida yil. */
export function rangeLabel(t: TFunction, from: string, to: string): string {
  const label = rangeText(t, from, to);
  return from.slice(0, 4) === to.slice(0, 4) && to.slice(0, 4) === DEMO_TODAY.slice(0, 4)
    ? label
    : `${label}, ${from.slice(0, 4) === to.slice(0, 4) ? to.slice(0, 4) : `${from.slice(0, 4)}–${to.slice(0, 4)}`}`;
}

function rangeText(t: TFunction, from: string, to: string): string {
  const a = parseDay(from);
  const b = parseDay(to);
  if (from === to)
    return t('range.day', { day: b.getUTCDate(), month: monthName(t, b.getUTCMonth()) });
  if (a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()) {
    return t('range.span', {
      from: a.getUTCDate(),
      to: b.getUTCDate(),
      month: monthName(t, b.getUTCMonth()),
    });
  }
  return t('range.cross', {
    from: a.getUTCDate(),
    fromMonth: monthName(t, a.getUTCMonth()),
    to: b.getUTCDate(),
    toMonth: monthName(t, b.getUTCMonth()),
  });
}

/** Ism → bosh harflar (avatar). */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}
