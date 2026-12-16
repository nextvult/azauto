import { settingDefault } from '@azauto/shared';
import { useVirtualizer } from '@tanstack/react-virtual';
import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { EmptyState, ErrorState, SkeletonList, Spinner } from '@/ui';
import { NEXT_PAGE_ONCE } from '@/lib/infinite';
import { useNotificationsList } from '../queries';
import type { NotificationItem } from '../types';
import { NotificationRow } from './NotificationRow';

/** F.14.2: oxirgi 5 qator ko'ringanda keyingi sahifa. */
const PREFETCH_ROWS = 5;
const ESTIMATED_ROW_PX = 88;
/** Odatiy (bir qatorli) bildirishnoma qatori balandligi — skelet qatori shunga teng. */
const SKELETON_ROW_PX = 64;

/**
 * Kursorli ro'yxat (F.5.4), virtual (F.14.2: 50 dan ko'p bo'lishi mumkin). Eng yangisi tepada
 * (`lastAt desc`); bo'sh bo'lsa «Bildirishnoma yo'q» (manba 3.5).
 */
export function NotificationsList(props: {
  onOpen: (n: NotificationItem) => void;
  enabled?: boolean;
}): ReactNode {
  const { t, i18n } = useTranslation('notifications');
  const { query, items } = useNotificationsList(props.enabled ?? true);
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const locale = i18n.resolvedLanguage ?? 'uz';
  const scrollRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ESTIMATED_ROW_PX,
    getItemKey: (i) => items[i]?.id ?? i,
    overscan: 5,
  });
  const virtualItems = virtualizer.getVirtualItems();
  const lastIndex = virtualItems.at(-1)?.index ?? -1;

  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = query;
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || isError) return;
    if (lastIndex >= items.length - PREFETCH_ROWS) void fetchNextPage(NEXT_PAGE_ONCE);
  }, [lastIndex, items.length, hasNextPage, isFetchingNextPage, isError, fetchNextPage]);

  if (query.isPending) {
    // Ro'yxat qobig'i (`notif-list` balandligi) bilan: ma'lumot kelganda panel/sahifa siljimaydi.
    return (
      <div className="notif-list" data-skeleton="">
        <SkeletonList rows={6} rowHeight={SKELETON_ROW_PX} label={t('common:loading')} />
      </div>
    );
  }
  if (query.isError && items.length === 0) {
    return (
      <ErrorState
        message={errorMessage(query.error)}
        requestId={query.error.requestId}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (items.length === 0) return <EmptyState title={t('empty')} />;

  return (
    <div ref={scrollRef} className="notif-list">
      <div
        role="list"
        aria-label={t('title')}
        className="notif-list__inner"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualItems.map((v) => {
          const item = items[v.index];
          if (!item) return null;
          return (
            <div
              key={v.key}
              role="listitem"
              aria-setsize={hasNextPage ? -1 : items.length}
              aria-posinset={v.index + 1}
              data-index={v.index}
              ref={virtualizer.measureElement}
              className="notif-list__item"
              style={{ transform: `translateY(${v.start}px)` }}
            >
              <NotificationRow
                item={item}
                locale={locale}
                timeZone={timeZone}
                onOpen={props.onOpen}
              />
            </div>
          );
        })}
      </div>
      {isFetchingNextPage && <Spinner label={t('loadingMore')} size="sm" />}
    </div>
  );
}
