import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { useInfiniteList } from '@/lib/infinite';
import { conversationKeys } from '../keys';
import type { Conversation, ConversationCounts, InboxFilters } from '../types';
import { flattenConversations, type ConversationPages } from './cache';
import { useMemo } from 'react';

/** A.5.2: inbox sahifasi 50 ta (2.5.2). */
export const INBOX_PAGE_SIZE = 50;
/** F.5.1: ro'yxatlar 15 s (socket bilan yangilanadi). */
const LIST_STALE_MS = 15_000;
const COUNTS_STALE_MS = 15_000;

/** F.5.4: kursorli inbox ro'yxati; segment key ichida (F.9). */
export function useConversationList(filters: InboxFilters) {
  const segment = useSegment();
  const query = useInfiniteList<Conversation>({
    queryKey: conversationKeys.list(segment, filters),
    path: '/conversations',
    filters,
    limit: INBOX_PAGE_SIZE,
    staleTime: LIST_STALE_MS,
  });
  const items = useMemo(
    () => flattenConversations(query.data as ConversationPages | undefined),
    [query.data],
  );
  return { query, items, segment };
}

/** `GET /conversations/counts` (2.5.4): «Javobsiz N», «Yangi kelganlar N», menyu belgisi. */
export function useConversationCounts(
  enabled = true,
): UseQueryResult<ConversationCounts, ApiError> {
  const segment = useSegment();
  return useQuery<ConversationCounts, ApiError>({
    queryKey: conversationKeys.counts(segment),
    queryFn: ({ signal }) => api.get<ConversationCounts>('/conversations/counts', { signal }),
    staleTime: COUNTS_STALE_MS,
    enabled,
  });
}

/** Menyu belgisi (`NavItem.badge`): o'qilmagan suhbatlar soni; 0 bo'lsa belgi yo'q. */
export function useInboxBadge(): number | null {
  const { data } = useConversationCounts();
  return data && data.unread > 0 ? data.unread : null;
}

export type OwnerOption = { id: string; name: string };

const OWNERS_PAGE_SIZE = 100;
const OWNERS_MAX_PAGES = 20;

/** Admin «Mas'ul» filtri: faol xodimlar (`GET /users`, `users.readBasic`). */
export function useOwnerOptions(enabled: boolean): UseQueryResult<OwnerOption[], ApiError> {
  return useQuery<OwnerOption[], ApiError>({
    queryKey: conversationKeys.owners,
    queryFn: async ({ signal }) => {
      const out: OwnerOption[] = [];
      let cursor: string | undefined;
      for (let i = 0; i < OWNERS_MAX_PAGES; i++) {
        const page = await api.get<{
          items: Array<OwnerOption & { isActive: boolean }>;
          nextCursor: string | null;
        }>('/users', { query: { limit: OWNERS_PAGE_SIZE, cursor }, signal });
        out.push(...page.items.filter((u) => u.isActive).map((u) => ({ id: u.id, name: u.name })));
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return out;
    },
    staleTime: 60_000,
    enabled,
  });
}
