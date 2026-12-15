import type { DistributionPutBody, Segment, StagesPutBody } from '@azauto/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import type { PipelineStage } from '@/app/bootQueries';
import { getDistribution, putDistribution, putStages } from './api';
import { distributionKeys, distributionMutationKey, pipelineKeys } from './keys';
import type { DistributionResponse } from './types';

/** Voronkani saqlash (butun ro'yxat). Muvaffaqiyatda `pipelineKeys.all(segment)` bekor qilinadi (F.5.3). */
export function useSaveStages(segment: Segment) {
  const qc = useQueryClient();
  return useMutation<PipelineStage[], ApiError, StagesPutBody>({
    mutationFn: (body) => putStages(segment, body),
    onSuccess: (items) => {
      qc.setQueryData(pipelineKeys.stages(segment), items);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: pipelineKeys.all(segment) }),
  });
}

const DISTRIBUTION_STALE_MS = 30_000;

export function useDistribution(segment: Segment) {
  return useQuery<DistributionResponse, ApiError>({
    queryKey: distributionKeys.all(segment),
    queryFn: ({ signal }) => getDistribution(segment, signal),
    staleTime: DISTRIBUTION_STALE_MS,
  });
}

/** Keshdagi joriy holatdan PUT tanasi (faqat `userId` va `receivesLeads`: `.strict()`). */
export function toDistributionBody(
  d: Pick<DistributionResponse, 'mode' | 'members'>,
): DistributionPutBody {
  return {
    mode: d.mode,
    members: d.members.map((m) => ({ userId: m.userId, receivesLeads: m.receivesLeads })),
  };
}

export type DistributionChange =
  { mode: DistributionResponse['mode'] } | { userId: string; receivesLeads: boolean };

/** Keshdagi javobga o'zgarishni qo'llaydi (optimistik ko'rinish uchun). */
export function applyDistributionChange(
  d: DistributionResponse,
  change: DistributionChange,
): DistributionResponse {
  if ('mode' in change) return { ...d, mode: change.mode };
  return {
    ...d,
    members: d.members.map((m) =>
      m.userId === change.userId ? { ...m, receivesLeads: change.receivesLeads } : m,
    ),
  };
}

function lastInQueue(qc: QueryClient, segment: Segment): boolean {
  return qc.isMutating({ mutationKey: distributionMutationKey(segment) }) <= 1;
}

/**
 * Rejim va tumbler darhol saqlanadi (manba 4.2). Optimistik (F.5.5): kesh darhol yangilanadi,
 * PUT lar ketma-ket (`scope`), har biri o'z vaqtidagi to'liq holatni yuboradi. Xatoda kesh serverdan
 * qayta olinadi (qaytarish). Navbat tugagandan keyingina serverdagi haqiqiy javob keshga yoziladi.
 */
export function useSaveDistribution(segment: Segment) {
  const qc = useQueryClient();
  const key = distributionKeys.all(segment);
  return useMutation<DistributionResponse, ApiError, DistributionChange, unknown>({
    mutationKey: distributionMutationKey(segment),
    scope: { id: `distribution:${segment}` },
    mutationFn: () => {
      // `onMutate` kesh holatini allaqachon yangilagan.
      const current = qc.getQueryData<DistributionResponse>(key);
      if (!current) throw new Error('distribution: kesh bo‘sh');
      return putDistribution(segment, toDistributionBody(current));
    },
    onMutate: async (change) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<DistributionResponse>(key, (d) =>
        d ? applyDistributionChange(d, change) : d,
      );
    },
    onSuccess: (res) => {
      if (lastInQueue(qc, segment)) qc.setQueryData(key, res);
    },
    onError: () => qc.invalidateQueries({ queryKey: key }),
  });
}
