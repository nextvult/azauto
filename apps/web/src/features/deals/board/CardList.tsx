import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useInfiniteScroll } from '@/lib/infinite';
import { Button } from '@/ui';
import type { DealCard } from '../types';
import { DealCardView } from './DealCardView';

/** F.14.2: ustun 20 dan ko'p kartochka to'plasa virtual ro'yxat. */
export const VIRTUAL_THRESHOLD = 20;
const ESTIMATED_CARD_PX = 112;
/** F.14.2: oxirgi 5 qator ko'ringanda keyingi sahifa. */
const PREFETCH_ROWS = 5;

export type CardListProps = {
  cards: readonly DealCard[];
  column: string;
  /** Ro'yxat nomi (ekran o'qish moslamasi uchun, tarjima qilingan). */
  label: string;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
};

function LoadMore(p: Pick<CardListProps, 'hasNextPage' | 'isFetchingNextPage' | 'fetchNextPage'>) {
  const { t } = useTranslation('deals');
  const sentinel = useInfiniteScroll(p);
  if (!p.hasNextPage) return null;
  return (
    <div className="deal-list-more">
      <span ref={sentinel} aria-hidden="true" />
      <Button variant="ghost" loading={p.isFetchingNextPage} onClick={() => void p.fetchNextPage()}>
        {t('column.loadMore')}
      </Button>
    </div>
  );
}

function PlainList({ cards, column, label }: CardListProps) {
  return (
    <ul className="deal-list" aria-label={label}>
      {cards.map((c, i) => (
        <li key={c.dealId} aria-posinset={i + 1} aria-setsize={cards.length}>
          <DealCardView card={c} column={column} />
        </li>
      ))}
    </ul>
  );
}

/**
 * Virtual ro'yxat (`@tanstack/react-virtual`, balandlik o'zgaruvchan — `measureElement`).
 * Ekran o'qish moslamasi uchun har qatorda `aria-posinset`/`aria-setsize` (to'liq son).
 */
function VirtualList(p: CardListProps) {
  const { cards, column, label, hasNextPage, isFetchingNextPage, fetchNextPage } = p;
  const scrollRef = useRef<HTMLDivElement>(null);
  // Virtualizer funksiyalari memo qilinmaydi — bu komponent React Compiler'siz ishlaydi (kutilgan).
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: cards.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ESTIMATED_CARD_PX,
    overscan: 5,
    getItemKey: (i) => cards[i]!.dealId,
    initialRect: { width: 280, height: 800 },
  });
  const virtualItems = virtualizer.getVirtualItems();
  const lastIndex = virtualItems.at(-1)?.index ?? -1;

  useEffect(() => {
    if (lastIndex >= cards.length - PREFETCH_ROWS && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [lastIndex, cards.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div ref={scrollRef} className="deal-list-scroll">
      <ul
        className="deal-list deal-list-virtual"
        aria-label={label}
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualItems.map((v) => {
          const c = cards[v.index]!;
          return (
            <li
              key={v.key}
              data-index={v.index}
              ref={virtualizer.measureElement}
              aria-posinset={v.index + 1}
              aria-setsize={cards.length}
              style={{ transform: `translateY(${v.start}px)` }}
            >
              <DealCardView card={c} column={column} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CardList(p: CardListProps) {
  return (
    <>
      {p.cards.length > VIRTUAL_THRESHOLD ? <VirtualList {...p} /> : <PlainList {...p} />}
      <LoadMore
        hasNextPage={p.hasNextPage}
        isFetchingNextPage={p.isFetchingNextPage}
        fetchNextPage={p.fetchNextPage}
      />
    </>
  );
}
