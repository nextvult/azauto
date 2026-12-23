import type { TFunction } from 'i18next';

// Maket raqam ko'rinishi: minglar oddiy bo'shliq bilan («43 452 118»), dollar ikki kasr bilan
// («$3 434.95»), manfiy — «−» (U+2212) belgisi bilan («−$52.33»).

const MINUS = '−';

function groupInt(n: number): string {
  return String(Math.trunc(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** `$3 434.95`, manfiyda `−$3.55`. `plus` — musbatda `+$187.51`. */
export function usd(n: number, o: { plus?: boolean } = {}): string {
  const abs = Math.abs(n);
  const cents = Math.round(abs * 100);
  const s = `$${groupInt(Math.trunc(cents / 100))}.${String(cents % 100).padStart(2, '0')}`;
  if (n < 0 && cents > 0) return `${MINUS}${s}`;
  return o.plus && cents > 0 ? `+${s}` : s;
}

/** `−$3.55` — ushlanma (musbat qiymat manfiy ko'rsatiladi). */
export const minusUsd = (n: number) => usd(-Math.abs(n));

/** `276.68` — formula qatori uchun ($ belgisisiz). */
export function plain(n: number): string {
  return usd(Math.abs(n)).slice(1);
}

/** `43 452 118` */
export function num(n: number): string {
  return `${n < 0 ? MINUS : ''}${groupInt(Math.round(n))}`;
}

/** `107:32` (soat:daqiqa). */
export function hm(min: number): string {
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
}

/** `3 soat 7 daq` / `38 daq` (i18n). */
export function duration(t: TFunction, min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return t('payroll:fmt.min', { m });
  return m ? t('payroll:fmt.hourMin', { h, m }) : t('payroll:fmt.hour', { h });
}

/** `2026-12` → `Dekabr 2026` (yoki `dekabr 2026`). */
export function monthName(t: TFunction, ym: string, lower = false): string {
  const [y, m] = ym.split('-');
  const name = t(`payroll:months.${Number(m) - 1}`);
  return `${lower ? name.toLowerCase() : name} ${y}`;
}

/**
 * `16-dek` (uz) / `16 дек` (ru). Brauzerning `Intl` i `uz` uchun oy nomini bermaydi («M12 16»),
 * shuning uchun oy nomi tarjimadan olinadi. `time` — `16-dek 20:31`.
 */
export function dayMonth(t: TFunction, d: Date, o: { time?: boolean } = {}): string {
  const date = t('payroll:fmt.dayMonth', {
    d: d.getDate(),
    mon: t(`payroll:monthsShort.${d.getMonth()}`),
  });
  if (!o.time) return date;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${date} ${hh}:${mm}`;
}

export function initials(name: string): string {
  const [a = '', b = ''] = name.split(/\s+/);
  return (a.charAt(0) + b.charAt(0)).toUpperCase();
}
