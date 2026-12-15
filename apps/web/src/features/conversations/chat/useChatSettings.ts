import { settingDefault } from '@azauto/shared';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import type { InterventionReason } from './types';

/** Chat ishlatadigan ochiq sozlamalar (2.20): bo'lmasa registr standarti. */
export function useChatSettings() {
  const { data } = usePublicSettingsQuery();
  return {
    timeZone: data?.['company.timezone'] ?? settingDefault('company.timezone'),
    /** ⚠ «yetib bormagan bo'lishi mumkin» chegarasi (2.3.5). */
    uncertainMs:
      (data?.['messages.uncertainAfterSeconds'] ??
        settingDefault('messages.uncertainAfterSeconds')) * 1000,
    maxUploadBytes: data?.['files.maxUploadBytes'] ?? settingDefault('files.maxUploadBytes'),
    reasons: (data?.['messages.interventionReasons'] ??
      settingDefault('messages.interventionReasons')) as InterventionReason[],
  };
}
