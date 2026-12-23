import { settingDefault } from '@azauto/shared';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { formatDate } from '@/lib/format';

/** Vaqt kompaniya vaqt zonasida (6.4.8), brauzernikida emas. */
export function useFmt() {
  const { locale } = useLocale();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  return {
    locale,
    timeZone,
    dateTime: (iso: string | null | undefined) =>
      iso ? formatDate(iso, { locale, timeZone, style: 'datetime' }) : '—',
  };
}
