import { useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { useLocale } from '@/app/preferences';
import { formatDate } from '@/lib/format';
import { NEXT_PAGE_ONCE } from '@/lib/infinite';
import { Button, EmptyState, ErrorState, SkeletonList } from '@/ui';
import { nowMs } from '../presence/clock';
import type { Conversation } from '../types';
import { ConversationItem } from './ConversationItem';
import type { useConversationList } from './queries';

/** Qator balandligi taxmini (px); haqiqiysi `measureElement` bilan o'lchanadi (F.14.2). */
const ROW_ESTIMATE = 64;
/** F.14.2: oxirgi 5 qator ko'ringanda keyingi sahifa. */
const PREFETCH_ROWS = 5;

export type ConversationListProps = {
  list: ReturnType<typeof useConversationList>;
  /** Tanlangan suhbat (`:id`). */
  selectedId: string | undefined;
  /** `/inbox/:id` + filtr query'i. */
  hrefFor: (clientId: string) => string;
  filtered: boolean;
  timeZone: string;
  /**
   * Guruh sarlavhalari (maket 03 `sh-guruh-nom`): server «javob kutayotganlar»ni tepada beradi
   * (`needsReply DESC`). `null` — filtrlangan ro'yxat, sarlavhasiz.
   */
  needsReplyTotal?: number | null;
};

/** Bugun — vaqt, boshqa kun — sana (kompaniya zonasida). */
function timeLabel(at: string, opts: { locale: string; timeZone: string; today: string }): string {
  const sameDay = formatDate(at, { ...opts, style: 'date' }) === opts.today;
  return formatDate(at, { ...opts, style: sameDay ? 'time' : 'date' });
}

/** Javob kutish davomiyligi (maket «17 daq», «1 soat»). */
function waitParts(
  at: string,
  now: number,
): { unit: 'waitMin' | 'waitHour' | 'waitDay'; count: number } {
  const min = Math.max(0, Math.floor((now - new Date(at).getTime()) / 60_000));
  if (min < 60) return { unit: 'waitMin', count: min };
  const h = Math.floor(min / 60);
  if (h < 24) return { unit: 'waitHour', count: h };
  return { unit: 'waitDay', count: Math.floor(h / 24) };
}

/** Javob kutish darajasi: 15 daqiqadan — ogohlantirish (sariq), 1 soatdan — xavf (qizil). */
function waitLevel(at: string, now: number): 'warn' | 'danger' | undefined {
  const min = (now - new Date(at).getTime()) / 60_000;
  if (min >= 60) return 'danger';
  if (min >= 15) return 'warn';
  return undefined;
}

/**
 * Ro'yxat qayerda turgani (filtr bo'yicha). Telefonda chat ochilganda ro'yxat yopiladi (F.14.4);
 * «Orqaga» bosilganda u yana tepadan boshlanardi — xodim joyini yo'qotardi (jonli sinov).
 */
let savedScroll: { key: string; top: number } = { key: '', top: 0 };

/** Kursorli virtual ro'yxat (F.5.4, F.14.2). */
export function ConversationList({
  list,
  selectedId,
  hrefFor,
  filtered,
  timeZone,
  needsReplyTotal = null,
}: ConversationListProps) {
  const { t } = useTranslation(['conversations', 'common']);
  const { locale } = useLocale();
  const { query, items } = list;
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollKey = hrefFor('');
  const [initialOffset] = useState(() => (savedScroll.key === scrollKey ? savedScroll.top : 0));

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual: memo'lanmaydigan hook (rasmiy naqsh).
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    initialOffset,
    estimateSize: () => ROW_ESTIMATE,
    getItemKey: (i) => items[i]?.clientId ?? i,
    overscan: 8,
  });
  const virtualItems = virtualizer.getVirtualItems();

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const lastVisible = virtualItems.at(-1)?.index ?? -1;
  useEffect(() => {
    if (
      lastVisible >= items.length - PREFETCH_ROWS &&
      items.length > 0 &&
      hasNextPage &&
      !isFetchingNextPage
    ) {
      void fetchNextPage(NEXT_PAGE_ONCE);
    }
  }, [lastVisible, items.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Kutish vaqti («17 daq») daqiqasiga yangilanadi.
  const [now, setNow] = useState(() => nowMs());
  useEffect(() => {
    const id = setInterval(() => setNow(nowMs()), 60_000);
    return () => clearInterval(id);
  }, []);

  const measure = useCallback(
    (el: Element | null) => {
      if (el) virtualizer.measureElement(el);
    },
    [virtualizer],
  );

  if (query.isPending) {
    return (
      <div className="conv-list conv-list--skeleton">
        <SkeletonList rows={12} rowHeight={ROW_ESTIMATE} label={t('list.loading')} />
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
  if (items.length === 0) {
    return <EmptyState title={filtered ? t('list.emptyFiltered') : t('list.empty')} />;
  }

  const today = formatDate(new Date(now).toISOString(), { locale, timeZone, style: 'date' });
  const waitLabel = (at: string) => {
    const w = waitParts(at, now);
    return t(`item.${w.unit}`, { count: w.count });
  };
  const grouped = needsReplyTotal !== null && items.some((r) => r.needsReply);
  const headingOf = (i: number): string | null => {
    if (!grouped) return null;
    const cur = items[i];
    if (!cur) return null;
    const prevRow = items[i - 1];
    if (cur.needsReply && !prevRow) return 'waiting';
    if (!cur.needsReply && (!prevRow || prevRow.needsReply)) return 'other';
    return null;
  };
  const timeOpts = { locale, timeZone, today };

  return (
    <div
      ref={scrollRef}
      className="conv-list"
      data-testid="conversation-scroll"
      onScroll={(e) => {
        savedScroll = { key: scrollKey, top: e.currentTarget.scrollTop };
      }}
    >
      <div
        role="list"
        aria-label={t('list.label')}
        className="conv-list__inner"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualItems.map((v) => {
          const row: Conversation | undefined = items[v.index];
          if (!row) return null;
          const heading = headingOf(v.index);
          const waiting = row.needsReply && row.lastInboundAt;
          return (
            <div
              key={v.key}
              ref={measure}
              data-index={v.index}
              className="conv-list__row"
              data-divider={(v.index > 0 && !heading) || undefined}
              style={{ transform: `translateY(${v.start}px)` }}
            >
              {heading && (
                <p className="conv-list__group">
                  {heading === 'waiting' ? (
                    <>
                      {t('list.groupWaiting')} <span>· {needsReplyTotal}</span>
                    </>
                  ) : (
                    t('list.groupOther')
                  )}
                </p>
              )}
              <ConversationItem
                row={row}
                to={hrefFor(row.clientId)}
                time={
                  waiting ? waitLabel(row.lastInboundAt!) : timeLabel(row.lastMessage.at, timeOpts)
                }
                timeTitle={
                  waiting
                    ? t('item.waitingSince', {
                        time: formatDate(row.lastInboundAt!, { ...timeOpts, style: 'time' }),
                      })
                    : undefined
                }
                wait={waiting ? waitLevel(row.lastInboundAt!, now) : undefined}
                selected={row.clientId === selectedId}
                position={v.index + 1}
                total={items.length}
              />
            </div>
          );
        })}
      </div>
      {query.isError && (
        <div role="alert" className="conv-list__error">
          <span>{t('page.loadFailed')}</span>
          <Button onClick={() => void query.fetchNextPage()}>{t('page.retry')}</Button>
        </div>
      )}
      {hasNextPage && (
        <div className="conv-list__more">
          <Button loading={isFetchingNextPage} onClick={() => void fetchNextPage(NEXT_PAGE_ONCE)}>
            {t('list.loadMore')}
          </Button>
        </div>
      )}
    </div>
  );
}
