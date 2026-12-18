import { useTranslation } from 'react-i18next';
import { settingDefault } from '@azauto/shared';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { formatDate } from '@/lib/format';
import { formatAmount } from './logic';

/**
 * Sahifa formatlari: summa valyuta bilan (`300 000 so'm`, `120 $`) va sana kompaniya vaqt zonasida
 * (brauzernikida emas; sana filtri ham shu zonada, 4.11.4).
 */
export function useFormat() {
  const { t } = useTranslation('payments');
  const { locale } = useLocale();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  return {
    money: (amount: string, currency: string) =>
      `${formatAmount(amount)} ${currency === 'USD' ? t('currencyUsd') : t('currency')}`,
    dateTime: (iso: string) => formatDate(iso, { locale, timeZone, style: 'datetime' }),
  };
}
