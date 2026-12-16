import type { Locale } from '@azauto/shared';
import type { TFunction } from 'i18next';
import { formatNumber } from '@/lib/format';
import type { Localized } from './demo';

export function pick(text: Localized, locale: Locale): string {
  return locale === 'ru' ? text.ru : text.uz;
}

/** Son: guruhlab, kasr — vergul bilan (`6,1`, `1,67`). */
export function num(n: number, locale: Locale): string {
  return formatNumber(n, locale);
}

/** Daqiqa → «1 s 38 daq» / «38 daq». */
export function minutesLabel(t: TFunction, min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? t('duration.hm', { h, m }) : t('duration.m', { m });
}

/** Soniya → «4 daq 12 s» (soniya ikki xonali). */
export function secondsLabel(t: TFunction, sec: number): string {
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, '0');
  return t('duration.ms', { m, s });
}

/** `YYYY-MM-DD` → «15-dekabr» / «15 декабря». */
export function dayLabel(t: TFunction, day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  const month = t('months').split(',')[d.getUTCMonth()] ?? '';
  return t('dateLabel', { day: d.getUTCDate(), month });
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}
