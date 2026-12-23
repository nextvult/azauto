import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import type { AuditListFilters } from '@/api/keys';
import { useFlatItems, useInfiniteList } from '@/lib/infinite';
import { useSegment } from '@/app/segmentStore';
import type { InterventionEntry, InterventionListFilters } from './interventions';
import { auditActorKeys, auditKeys, interventionKeys } from './keys';
import type { AuditEntry } from './types';

/** A.5.2 standarti: tarix/audit 50 (F.5.4). */
export const AUDIT_PAGE_SIZE = 50;
/** F.5.6: tarix/audit 60 s. */
const AUDIT_STALE_TIME_MS = 60_000;

export function useAuditList(filters: AuditListFilters, enabled: boolean) {
  const query = useInfiniteList<AuditEntry>({
    queryKey: auditKeys.list(filters),
    path: '/audit',
    filters,
    limit: AUDIT_PAGE_SIZE,
    enabled,
    staleTime: AUDIT_STALE_TIME_MS,
  });
  const items = useFlatItems(query.data);
  return { query, items };
}

/** Aralashuvlar jurnali (TZ 2.8.7): kursor bilan, 50 tadan. */
export function useInterventionsList(filters: InterventionListFilters, enabled: boolean) {
  const segment = useSegment();
  const query = useInfiniteList<InterventionEntry>({
    queryKey: interventionKeys.list(segment, filters),
    path: '/interventions',
    filters,
    limit: AUDIT_PAGE_SIZE,
    enabled,
    staleTime: AUDIT_STALE_TIME_MS,
    segment,
  });
  const items = useFlatItems(query.data);
  return { query, items };
}

export type AuditActor = { id: string; name: string; isActive: boolean };

const ACTORS_PAGE_SIZE = 100;
const ACTORS_MAX_PAGES = 20;

/**
 * Xodimlar ro'yxati (`GET /users`, `users.read` yoki `users.readBasic`): filtr tanlovi va yozuvdagi
 * `actorId` → ism. Backend max 100 ta qaytaradi, shuning uchun kursor bo'yicha hammasi olinadi.
 */
export function useAuditActors(enabled: boolean): UseQueryResult<AuditActor[], ApiError> {
  return useQuery<AuditActor[], ApiError>({
    queryKey: auditActorKeys.all,
    queryFn: async ({ signal }) => {
      const out: AuditActor[] = [];
      let cursor: string | undefined;
      for (let i = 0; i < ACTORS_MAX_PAGES; i++) {
        const page = await api.get<{ items: AuditActor[]; nextCursor: string | null }>('/users', {
          query: { limit: ACTORS_PAGE_SIZE, cursor },
          signal,
        });
        out.push(...page.items);
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return out;
    },
    staleTime: 5 * 60_000,
    enabled,
  });
}
