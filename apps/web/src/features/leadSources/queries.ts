import type { LeadSourceCreateBody, LeadSourcePatchBody } from '@azauto/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import {
  createLeadSource,
  deleteLeadSource,
  getLeadSettings,
  listLeadSources,
  listOwners,
  patchLeadSetting,
  updateLeadSource,
  type LeadSettingKey,
  type LeadSettings,
} from './api';
import { leadSourceKeys } from './keys';
import type { LeadSource, Owner } from './schemas';

/** F.5.1: xodimlar ro'yxati 60 s. */
const OWNERS_STALE_MS = 60_000;

export function useLeadSources() {
  const segment = useSegment();
  return useQuery<LeadSource[], ApiError>({
    queryKey: leadSourceKeys.list(segment),
    queryFn: ({ signal }) => listLeadSources(signal),
  });
}

export function useLeadOwners(enabled: boolean) {
  return useQuery<Owner[], ApiError>({
    queryKey: leadSourceKeys.owners,
    queryFn: ({ signal }) => listOwners(signal),
    staleTime: OWNERS_STALE_MS,
    enabled,
  });
}

/** F.5.3 / F.5.5: sozlama o'zgarishlari optimistic emas — `onSettled` da keng prefiks bekor. */
function useInvalidateSources() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: leadSourceKeys.all });
}

export function useCreateLeadSource() {
  const invalidate = useInvalidateSources();
  return useMutation<LeadSource, ApiError, LeadSourceCreateBody>({
    mutationFn: createLeadSource,
    onSettled: invalidate,
  });
}

export function useUpdateLeadSource() {
  const invalidate = useInvalidateSources();
  return useMutation<LeadSource, ApiError, { id: string; patch: LeadSourcePatchBody }>({
    mutationFn: ({ id, patch }) => updateLeadSource(id, patch),
    onSettled: invalidate,
  });
}

export function useDeleteLeadSource() {
  const invalidate = useInvalidateSources();
  return useMutation<void, ApiError, string>({
    mutationFn: deleteLeadSource,
    onSettled: invalidate,
  });
}

export function useLeadSettings(enabled: boolean) {
  const segment = useSegment();
  return useQuery<LeadSettings, ApiError>({
    queryKey: leadSourceKeys.leadSettings(segment),
    queryFn: ({ signal }) => getLeadSettings(signal),
    enabled,
  });
}

export function usePatchLeadSetting() {
  const qc = useQueryClient();
  const segment = useSegment();
  return useMutation<void, ApiError, { key: LeadSettingKey; value: boolean; version: number }>({
    mutationFn: (input) => patchLeadSetting({ ...input, segment }),
    // 409 `CONFLICT` da ham yangi `version` shu bekor qilish bilan keladi (F.5.5, avtomatik qayta yuborilmaydi).
    onSettled: () => qc.invalidateQueries({ queryKey: leadSourceKeys.leadSettings(segment) }),
  });
}
