import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { formatDate, formatMoney } from '@/lib/format';

/** Sozlama hali kelmagan bo'lsa — brauzer zonasi (keyin kompaniya zonasiga almashadi). */
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * F.12.1: sana kompaniya vaqt zonasida (`company.timezone`), pul — satr `Decimal` (songa
 * aylantirilmaydi), valyuta `company.currency.base` dan (kodda yozilmaydi).
 */
export function useCardFormat() {
  const { i18n } = useTranslation();
  const { data: settings } = usePublicSettingsQuery();
  const locale = i18n.resolvedLanguage ?? 'uz';
  const timeZone = settings?.['company.timezone'] ?? browserTimeZone();
  const currency = settings?.['company.currency']?.base;

  const date = useCallback(
    (iso: string | null | undefined, style: 'date' | 'datetime' = 'datetime') =>
      iso ? formatDate(iso, { locale, timeZone, style }) : '',
    [locale, timeZone],
  );
  const money = useCallback(
    (decimal: string | null | undefined) =>
      decimal ? formatMoney(decimal, currency ? { locale, currency } : { locale }) : '',
    [locale, currency],
  );
  return useMemo(() => ({ date, money, locale }), [date, money, locale]);
}
