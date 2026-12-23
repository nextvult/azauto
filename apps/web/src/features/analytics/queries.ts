import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchAnalyticsReport, type AnalyticsQuery } from './demo';
import { analyticsKeys } from './keys';

/** Analitika hisoboti (hozircha namuna, `demo.ts`). Filtr almashganda eski raqamlar qoladi. */
export function useAnalyticsReport(query: AnalyticsQuery) {
  return useQuery({
    queryKey: analyticsKeys.report(query),
    queryFn: () => fetchAnalyticsReport(query),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}
