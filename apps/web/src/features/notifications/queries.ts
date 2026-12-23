// Bildirishnomalar ro'yxati va o'qildi amallari (F.5.3–F.5.5).
import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { isApiError, errorMessage, type ApiError } from '@/api/errors';
import { type Page, useFlatItems, useInfiniteList } from '@/lib/infinite';
import { toast } from '@/ui';
import {
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_PAGE_SIZE,
  NOTIFICATIONS_PATH,
} from './api';
import { applyRead, clearUnread, decrementUnread, type NotificationsData } from './cache';
import { badgeKeys, notificationKeys } from './keys';
import type { Badges, NotificationItem } from './types';

/** Socket bilan yangilanadi (F.5.1: ro'yxatlar 15 s). */
const LIST_STALE_MS = 15_000;

export function useNotificationsList(enabled = true) {
  const query = useInfiniteList<NotificationItem>({
    queryKey: notificationKeys.list(),
    path: NOTIFICATIONS_PATH,
    limit: NOTIFICATIONS_PAGE_SIZE,
    enabled,
    staleTime: LIST_STALE_MS,
  });
  const items = useFlatItems(query.data);
  return { query, items };
}

/**
 * `/notifications` ro'yxatini oldindan yuklash (menyu/qo'ng'iroq hover yoki idle): birinchi sahifa
 * `useNotificationsList` bilan AYNAN bir xil kalit va so'rov (`useInfiniteList`: filtrsiz, `limit`).
 */
export function prefetchNotifications(qc: QueryClient): Promise<void> {
  return qc.prefetchInfiniteQuery<
    Page<NotificationItem>,
    ApiError,
    Page<NotificationItem>,
    readonly unknown[],
    string | undefined
  >({
    queryKey: notificationKeys.list(),
    queryFn: ({ pageParam, signal }) =>
      api.get<Page<NotificationItem>>(NOTIFICATIONS_PATH, {
        query: { cursor: pageParam, limit: NOTIFICATIONS_PAGE_SIZE },
        signal,
      }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: LIST_STALE_MS,
  });
}

type Snapshot = {
  list: NotificationsData | undefined;
  badges: Array<[readonly unknown[], Badges | undefined]>;
};

/**
 * NETWORK/TIMEOUT — banner (F.10), 403 — global toast (F.5.1.1). Qolganini hook ko'rsatadi
 * (masalan `NOTIFICATION_NOT_FOUND`).
 */
function reportError(e: ApiError): void {
  if (isApiError(e) && ['NETWORK', 'TIMEOUT', 'FORBIDDEN'].includes(e.code)) return;
  toast.error(errorMessage(e));
}

function useOptimisticRead<V>(
  mutationFn: (v: V) => Promise<void>,
  apply: (
    list: NotificationsData | undefined,
    badges: Badges | undefined,
    v: V,
  ) => {
    list: NotificationsData | undefined;
    badges: Badges | undefined;
  },
) {
  const qc = useQueryClient();
  return useMutation<void, ApiError, V, Snapshot>({
    mutationFn,
    onMutate: async (v) => {
      // F.5.5: eski so'rov javobi optimistic holatni bosib ketmasin.
      await Promise.all([
        qc.cancelQueries({ queryKey: notificationKeys.list() }),
        qc.cancelQueries({ queryKey: badgeKeys.all }),
      ]);
      const snapshot: Snapshot = {
        list: qc.getQueryData<NotificationsData>(notificationKeys.list()),
        badges: qc.getQueriesData<Badges>({ queryKey: badgeKeys.all }),
      };
      qc.setQueryData<NotificationsData>(
        notificationKeys.list(),
        (d) => apply(d, undefined, v).list,
      );
      qc.setQueriesData<Badges>({ queryKey: badgeKeys.all }, (b) => apply(undefined, b, v).badges);
      return snapshot;
    },
    onError: (e, _v, snapshot) => {
      // Rollback (F.5.5).
      if (snapshot) {
        qc.setQueryData(notificationKeys.list(), snapshot.list);
        for (const [key, value] of snapshot.badges) qc.setQueryData(key, value);
      }
      reportError(e);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: badgeKeys.all });
      void qc.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

/** «Ochish» (manba 3.5): bildirishnoma o'qilgan deb belgilanadi — optimistic. */
export function useMarkNotificationRead() {
  return useOptimisticRead<NotificationItem>(
    (n) => markNotificationRead(n.id),
    (list, badges, n) => ({
      list: applyRead(list, { ids: [n.id] }),
      badges: n.isRead ? badges : decrementUnread(badges, 1),
    }),
  );
}

/** «Hammasini o'qildi» — optimistic. */
export function useMarkAllNotificationsRead() {
  return useOptimisticRead<void>(
    () => markAllNotificationsRead(),
    (list, badges) => ({ list: applyRead(list, { all: true }), badges: clearUnread(badges) }),
  );
}
