import type { SettingScope, SettingsPatchBody } from '@azauto/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { settingsKeys } from '@/api/keys';
import { useSegment } from '@/app/segmentStore';
import { fetchSettings, patchSettings, resetSetting } from './api';
import { settingsPageKeys } from './keys';
import type { SettingsListResponse } from './schemas';

/** `GET /settings` (F.8.1). Xato sahifada ko'rsatiladi — global toast yo'q. */
export function useSettingsQuery() {
  const segment = useSegment();
  return useQuery<SettingsListResponse, ApiError>({
    queryKey: settingsPageKeys.list(segment),
    queryFn: ({ signal }) => fetchSettings(signal),
    meta: { silent: true },
  });
}

/**
 * `PATCH /settings`. Optimistic emas (F.5.5): server javobini kutadi, tugma band.
 * Xato formada ko'rsatiladi (`silent`); 403 da `me` baribir qayta olinadi (F.5.1.1).
 * Muvaffaqiyat yoki xatodan keyin butun `settings` keshi bekor (ommaviy sozlamalar ham, F.5.2.1).
 */
export function usePatchSettingsMutation() {
  const client = useQueryClient();
  return useMutation<SettingsListResponse, ApiError, SettingsPatchBody['items']>({
    mutationFn: patchSettings,
    meta: { silent: true },
    onSettled: () => client.invalidateQueries({ queryKey: settingsKeys.all }),
  });
}

export function useResetSettingMutation() {
  const client = useQueryClient();
  return useMutation<void, ApiError, { key: string; scope: SettingScope }>({
    mutationFn: ({ key, scope }) => resetSetting(key, scope),
    meta: { silent: true },
    onSettled: () => client.invalidateQueries({ queryKey: settingsKeys.all }),
  });
}
