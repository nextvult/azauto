import { analyticsResponse, queuedResponse, type AnalyticsResponse } from '@azauto/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { cleanParams } from '@/api/keys';
import { useSegment } from '@/app/segmentStore';
import type { Page } from '@/lib/infinite';
import type { AnalyticsFilter } from './filter';
import { analyticsKeys } from './keys';

export type UserOption = { id: string; name: string; isActive?: boolean };

/** `GET /analytics` (7.3). Filtr almashganda eski raqamlar ko'rinib turadi (`keepPreviousData`). */
export function useAnalyticsReport(filter: AnalyticsFilter) {
  const segment = useSegment();
  return useQuery<AnalyticsResponse, ApiError>({
    queryKey: analyticsKeys.report(segment, filter),
    queryFn: ({ signal }) =>
      api.get('/analytics', { query: cleanParams(filter), signal, schema: analyticsResponse }),
    placeholderData: keepPreviousData,
  });
}

/** Xodim filtri (7.3.1): o'chirilgan xodim ham (uning ma'lumoti chiqadi, 7.3.6). */
export function useAnalyticsUsers() {
  return useQuery<UserOption[], ApiError>({
    queryKey: analyticsKeys.users,
    queryFn: async ({ signal }) => {
      const out: UserOption[] = [];
      let cursor: string | undefined;
      for (let i = 0; i < 20; i++) {
        const page = await api.get<Page<UserOption>>('/users', {
          query: cleanParams({ limit: 100, cursor }),
          signal,
        });
        out.push(...page.items);
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return out.sort((a, b) => a.name.localeCompare(b.name));
    },
    staleTime: 60_000,
  });
}

/** `POST /analytics/rebuild` (`analytics.manage`, 7.16): rollup qayta hisoblanadi (fon ishi). */
export function useRebuildAnalytics() {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, { from?: string; to?: string }>({
    mutationFn: (body) => api.post('/analytics/rebuild', { body, schema: queuedResponse }),
    onSettled: () => qc.invalidateQueries({ queryKey: analyticsKeys.all }),
  });
}
