import { useQuery } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { fetchDeal } from '../api';
import { dealKeys } from '../keys';
import type { Deal } from '../types';

/** `GET /deals/:id` — doskadan tashqaridagi yopish oynalari uchun (`version`, A.5.4). */
export function useDealQuery(dealId: string) {
  const segment = useSegment();
  return useQuery<Deal, ApiError>({
    queryKey: dealKeys.detail(segment, dealId),
    queryFn: ({ signal }) => fetchDeal(dealId, signal),
    meta: { silent: true },
  });
}
