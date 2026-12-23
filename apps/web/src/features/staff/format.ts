import { settingDefault } from '@azauto/shared';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { formatDate, formatDayMonth, formatMoney, formatNumber } from '@/lib/format';

// Raqam va vaqt ko'rinishi (5-modul). Pul API'dan satr bo'lib keladi (5.2.6) — faqat ko'rsatish uchun
// formatlanadi, frontend hisob qilmaydi (5.9.1). Vaqt kompaniya vaqt zonasida (A.4.6).

const MINUS = '−';

/** `"495.87"` → `$495.87`; manfiy — `−$3.50`; `minus: true` — ushlanma sifatida `−$3.50`. */
export function usd(value: string, o: { minus?: boolean } = {}): string {
  const v = value.trim();
  const negative = v.startsWith('-');
  const [int = '0', frac = ''] = (negative ? v.slice(1) : v).split('.');
  const grouped = int.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const body = `$${grouped}.${frac.padEnd(2, '0').slice(0, 2)}`;
  const isZero = /^0*$/.test(int) && /^0*$/.test(frac);
  return (negative || o.minus) && !isZero ? `${MINUS}${body}` : body;
}

/** `"7260000.00"` → `7 260 000 so'm`. */
export function som(value: string, locale: string): string {
  return formatMoney(String(Math.round(Number(value))), { locale, currency: 'UZS' });
}

/** `3 soat 7 daq` / `38 daq`. */
export function duration(t: TFunction, min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return t('staff:fmt.min', { m });
  return m ? t('staff:fmt.hourMin', { h, m }) : t('staff:fmt.hour', { h });
}

/** `2026-12` → `Dekabr 2026`. */
export function monthName(t: TFunction, ym: string): string {
  const [y, m] = ym.split('-');
  return `${t(`staff:months.${Number(m) - 1}`)} ${y}`;
}

/** Formatlash yordamchilari: til va kompaniya vaqt zonasi bilan. */
export function useStaffFormat() {
  const { t, i18n } = useTranslation('staff');
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const locale = i18n.language === 'ru' ? 'ru' : 'uz';
  return useMemo(
    () => ({
      locale,
      timeZone,
      usd: (v: string, o?: { minus?: boolean }) => usd(v, o),
      som: (v: string) => som(v, locale),
      num: (v: number | string) => formatNumber(v, locale),
      time: (iso: string) => formatDate(iso, { locale, timeZone, style: 'time' }),
      dateTime: (iso: string) => formatDayMonth(iso, { locale, timeZone, time: true }),
      date: (iso: string) => formatDayMonth(iso, { locale, timeZone }),
      /** `YYYY-MM-DD` (kalendar sanasi, zonasiz) → «16-dek». */
      day: (d: string) => formatDayMonth(`${d}T12:00:00Z`, { locale, timeZone: 'UTC' }),
      duration: (min: number) => duration(t, min),
      month: (ym: string) => monthName(t, ym),
    }),
    [locale, timeZone, t],
  );
}

export type StaffFormat = ReturnType<typeof useStaffFormat>;

export function initials(name: string): string {
  const [a = '', b = ''] = name.trim().split(/\s+/);
  return (a.charAt(0) + b.charAt(0)).toUpperCase();
}

/** Zonaning `at` paytidagi UTC'dan siljishi (ms). */
function zoneOffsetMs(at: number, timeZone: string): number {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(at));
  const g = (type: string) => Number(p.find((x) => x.type === type)?.value ?? 0);
  return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - at;
}

/**
 * Kompaniya zonasidagi devor soati (`YYYY-MM-DDTHH:mm`, `<input type="datetime-local">`) → ISO
 * (UTC). Admin belgisi (5.8.6) shu zonada kiritiladi, brauzer zonasi boshqacha bo'lsa ham.
 */
export function wallTimeToIso(local: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - zoneOffsetMs(guess, timeZone);
  const exact = guess - zoneOffsetMs(first, timeZone);
  return new Date(exact).toISOString();
}

/** Hozirgi payt kompaniya zonasida `YYYY-MM-DDTHH:mm` ko'rinishida (forma boshlang'ich qiymati). */
export function nowWallTime(timeZone: string, now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + zoneOffsetMs(now.getTime(), timeZone));
  return shifted.toISOString().slice(0, 16);
}
