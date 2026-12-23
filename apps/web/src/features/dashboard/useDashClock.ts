import { settingDefault } from '@azauto/shared';
import { useEffect, useState } from 'react';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';

/** Kompaniya vaqt zonasi, til va «hozir» (har daqiqada yangilanadi: kutish vaqtlari jonli). */
export function useDashClock() {
  const settings = usePublicSettingsQuery();
  const { locale } = useLocale();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return { timeZone, locale, now };
}
