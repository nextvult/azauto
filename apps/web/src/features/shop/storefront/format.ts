import type { Locale } from '@azauto/shared';
import { isApiError } from '@/api/errors';
import { formatDate, formatMoney } from '@/lib/format';

/** Narx satr bo'lib keladi va songa aylantirilmaydi (F.8.5). */
export const uzs = (v: string, locale: Locale) => formatMoney(v, { locale, currency: 'UZS' });
export const usd = (v: string, locale: Locale) => formatMoney(v, { locale, currency: 'USD' });

/** Mijoz vaqti: do'kon mijozi kompaniya zonasini bilmaydi — brauzer zonasi. */
const browserZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export const dateTime = (iso: string, locale: Locale) =>
  formatDate(iso, { locale, timeZone: browserZone(), style: 'datetime' });
export const dateOnly = (iso: string, locale: Locale) =>
  formatDate(`${iso}T12:00:00Z`, { locale, timeZone: 'UTC', style: 'date' });

/** Aniq qoldiq (optom): `"3.000"` → `3`; manfiy yoki nol — tugagan. */
export function availableCount(v: string | undefined): string | null {
  if (v === undefined) return null;
  const t = v.trim();
  if (!/^-?\d+(\.\d+)?$/.test(t) || t.startsWith('-')) return null;
  const n = t.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return /^0+$/.test(n) ? null : n;
}

/** Manfiy summa satrda `-` bilan boshlanadi (qarz, 8.3.6). */
export const isNegative = (v: string) => v.trim().startsWith('-');
export const absMoney = (v: string) => v.trim().replace(/^-/, '');

/** Xato kodi → `shopfront:errors.<KOD>` (yo'q bo'lsa umumiy xato). */
export function errorKey(e: unknown): string {
  if (!isApiError(e)) return 'errors.UNKNOWN';
  if (e.code === 'NETWORK' || e.code === 'TIMEOUT') return 'offline';
  return `errors.${e.code}`;
}
