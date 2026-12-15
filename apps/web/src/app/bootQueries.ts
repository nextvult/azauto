import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { CustomFieldType, Segment, SettingKey, SettingValue, StageRole } from '@azauto/shared';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { authKeys, customFieldKeys, pipelineKeys, settingsKeys } from '@/api/keys';
import { setUser, useAuthStore, type AuthUser } from '@/auth/authStore';

// F.4.4.3: `authenticated` bo'lgach yuklanadigan yengil so'rovlar (F.5.6). Kam o'zgaradi,
// `settings.updated` socket hodisasi bekor qiladi (F.6.2).
const BOOT_STALE_TIME_MS = 5 * 60_000;

// Javob sxemalari `@azauto/shared` da yo'q (faqat so'rov sxemalari bor), shuning uchun turlar
// shared'dagi mavjud turlardan olinadi. Backend javobi: apps/api/src/modules/{pipeline,clients,settings}.
export type PublicSettings = Partial<{ [K in SettingKey]: SettingValue<K> }>;

export type PipelineStage = {
  id: string;
  segment: Segment;
  position: number;
  nameUz: string;
  nameRu: string | null;
  color: string;
  role: StageRole | null;
};

export type CustomField = {
  id: string;
  segment: Segment | null;
  name: string;
  type: CustomFieldType;
  options: string[];
  position: number;
};

/** Kirmagan foydalanuvchi uchun so'rov yuborilmaydi (login sahifasida 401 bo'lmasin). */
function useIsAuthenticated(): boolean {
  return useAuthStore((s) => s.status === 'authenticated');
}

/** `/auth/me`. Muvaffaqiyatda authStore yangilanadi: ruxsatlar o'zgarsa UI darhol ko'rinadi (F.7.1). */
export function useMeQuery(): UseQueryResult<AuthUser, ApiError> {
  const enabled = useIsAuthenticated();
  const query = useQuery<AuthUser, ApiError>({
    queryKey: authKeys.me,
    queryFn: ({ signal }) => api.get<AuthUser>('/auth/me', { signal }),
    staleTime: BOOT_STALE_TIME_MS,
    enabled,
  });
  const { data } = query;
  useEffect(() => {
    if (data && useAuthStore.getState().status === 'authenticated') setUser(data);
  }, [data]);
  return query;
}

export function usePublicSettingsQuery(): UseQueryResult<PublicSettings, ApiError> {
  const enabled = useIsAuthenticated();
  return useQuery<PublicSettings, ApiError>({
    queryKey: settingsKeys.public,
    queryFn: ({ signal }) => api.get<PublicSettings>('/settings/public', { signal }),
    staleTime: BOOT_STALE_TIME_MS,
    enabled,
  });
}

/** Voronka bosqichlari. `segment` Sozlamalar sahifasida yuqori panelga bog'liq emas (F.9.5.6). */
export function usePipelineStagesQuery(
  segment: Segment,
): UseQueryResult<PipelineStage[], ApiError> {
  const enabled = useIsAuthenticated();
  return useQuery<PipelineStage[], ApiError>({
    queryKey: pipelineKeys.stages(segment),
    queryFn: async ({ signal }) =>
      (await api.get<{ items: PipelineStage[] }>('/pipeline/stages', { signal, segment })).items,
    staleTime: BOOT_STALE_TIME_MS,
    enabled,
  });
}

/**
 * Qo'shimcha maydonlar. `?all=true`: ikkala segment maydonlari kelib, har birida `segment` bor;
 * shu sabab key segmentdan mustaqil va admin segmentni almashtirganda qayta so'ralmaydi.
 */
export function useCustomFieldsQuery(): UseQueryResult<CustomField[], ApiError> {
  const enabled = useIsAuthenticated();
  return useQuery<CustomField[], ApiError>({
    queryKey: customFieldKeys.all,
    queryFn: async ({ signal }) =>
      (await api.get<{ items: CustomField[] }>('/custom-fields', { query: { all: true }, signal }))
        .items,
    staleTime: BOOT_STALE_TIME_MS,
    enabled,
  });
}
