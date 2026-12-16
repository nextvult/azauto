import type { Segment, SettingScope, SettingsPatchBody } from '@azauto/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { settingsKeys } from '@/api/keys';
import { getActiveSegment, useSegment } from '@/app/segmentStore';
import { fetchSettings, patchSettings, resetSetting } from './api';
import { settingsPageKeys } from './keys';
import type { SettingsListResponse } from './schemas';

function settingsListQuery(segment: Segment) {
  return {
    queryKey: settingsPageKeys.list(segment),
    queryFn: ({ signal }: { signal: AbortSignal }) => fetchSettings(signal),
    meta: { silent: true },
  };
}

/** `GET /settings` (F.8.1). Xato sahifada ko'rsatiladi — global toast yo'q. */
export function useSettingsQuery() {
  const segment = useSegment();
  return useQuery<SettingsListResponse, ApiError>(settingsListQuery(segment));
}

/**
 * Sozlamalarni oldindan yuklash (menyudagi «Sozlamalar» hover/idle): `GET /settings` — Kompaniya,
 * Xavfsizlik, Ro'yxatlar bo'limlari AYNAN shu kalitni ishlatadi. Admin uchun birinchi bo'lim
 * (Voronka) ma'lumoti — boot so'rovi (`usePipelineStagesQuery`), u allaqachon keshda.
 */
export function prefetchSettingsHome(qc: QueryClient): Promise<void> {
  const segment = getActiveSegment();
  if (!segment) return Promise.resolve();
  return qc.prefetchQuery(settingsListQuery(segment));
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
