import type { Locale } from '@azauto/shared';
import type { TFunction } from 'i18next';
import { formatNumber } from '@/lib/format';
import type { Localized } from './demo';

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

export function isValidRange(from: string, to: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;
}

function monthName(t: TFunction, monthIdx: number): string {
  return t('range.months').split(',')[monthIdx] ?? '';
}

/** «1–15 dekabr», «15-dekabr», «28-noyabr – 3-dekabr». */
export function rangeLabel(t: TFunction, from: string, to: string): string {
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

export function dayMonth(t: TFunction, day: string): string {
  const d = parseDay(day);
  return monthName(t, d.getUTCMonth());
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
