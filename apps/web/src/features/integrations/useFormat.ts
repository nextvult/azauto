import { settingDefault } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { formatDate, formatNumber } from '@/lib/format';

/** Sana kompaniya vaqt zonasida; «oxirgi aloqa» — «hozir / n daqiqa oldin / n soat oldin» (manba 4.23). */
export function useFormat() {
  const { t } = useTranslation('integrations');
  const { locale } = useLocale();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const dateTime = (iso: string | null | undefined) =>
    iso ? formatDate(iso, { locale, timeZone, style: 'datetime' }) : '—';
  return {
    dateTime,
    number: (n: number) => formatNumber(n, locale),
    ago(iso: string | null | undefined, now = Date.now()): string {
      if (!iso) return '—';
      const min = Math.floor((now - new Date(iso).getTime()) / 60_000);
      if (min < 1) return t('ago.now');
      if (min < 60) return t('ago.minutes', { count: min });
      const h = Math.floor(min / 60);
      if (h < 24) return t('ago.hours', { count: h });
      return dateTime(iso);
    },
  };
}
