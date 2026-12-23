import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { fetchControlReport, type ControlQuery } from './demo';
import { badgeKeys, controlKeys, interventionKeys } from './keys';

/** Nazorat namunasi (`demo.ts`): davomat, javob tezligi, murabbiy, tizim holati. */
export function useControlReport(query: ControlQuery) {
  return useQuery({
    queryKey: controlKeys.report(query),
    queryFn: () => fetchControlReport(query),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}

/**
 * Aralashuvlar jurnali — HAQIQIY (`GET /interventions`, `interventions.read`; manba 01-4.8,
 * TZ 2.8.7). Shakl: apps/api/src/modules/conversations/interventions.service.ts `listInterventions`.
 */
export type InterventionRow = {
  id: string;
  createdAt: string;
  kind: 'MESSAGE' | 'CALL';
  user: { id: string; name: string | null };
  owner: { id: string; name: string | null };
  client: { id: string; name: string | null; number: number | null };
  reasonCode: string | null;
  comment: string | null;
  firstText: string | null;
  messageCount: number;
  callDurationSec: number | null;
};

/** Sahifada oxirgi yozuvlar (backend maksimumi 100). */
export const INTERVENTIONS_LIMIT = 50;

export function useLatestInterventions(enabled: boolean) {
  const segment = useSegment();
  return useQuery<{ items: InterventionRow[]; nextCursor: string | null }, ApiError>({
    queryKey: interventionKeys.latest(segment, INTERVENTIONS_LIMIT),
    queryFn: ({ signal }) =>
      api.get('/interventions', { query: { limit: INTERVENTIONS_LIMIT }, signal }),
    staleTime: 60_000,
    enabled,
  });
}

/** Muddati o'tgan vazifalar — HAQIQIY (`GET /badges` → `tasksOverdue`, joriy segment). */
export function useOverdueTasks() {
  const segment = useSegment();
  return useQuery<Record<string, number>, ApiError>({
    queryKey: badgeKeys.list(segment),
    queryFn: ({ signal }) => api.get('/badges', { signal }),
    staleTime: 30_000,
    meta: { silent: true },
  });
}
