import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useRef, type ReactNode } from 'react';
import type { DealCard } from '../types';

/** F.14.2: shu sondan ko'p qator bo'lsa ro'yxat virtualizatsiya qilinadi. */
export const VIRTUALIZE_AFTER = 50;
const ESTIMATED_ROW_PX = 96;
const OVERSCAN = 6;
/** Oxirgi shuncha qator ko'ringanda keyingi sahifa so'raladi. */
const NEAR_END = 5;

export type UnsortedListProps = {
  items: readonly DealCard[];
  label: string;
  renderRow: (card: DealCard) => ReactNode;
  /** Virtual rejimda: oxiriga yaqinlashganda keyingi sahifani olish. */
  onNearEnd: () => void;
};

/**
 * Qatorlar ro'yxati. 50 tagacha oddiy `<ul>`; undan ko'p bo'lsa — o'z aylanish konteyneri va
 * `@tanstack/react-virtual` (faqat ko'rinadigan qatorlar DOM'da, o'lchamlari `measureElement`).
 */
export function UnsortedList({ items, label, renderRow, onNearEnd }: UnsortedListProps) {
  const virtual = items.length > VIRTUALIZE_AFTER;
  if (!virtual) {
    return (
      <ul className="unsorted-list ui-stagger" aria-label={label}>
        {items.map((c) => (
          <li key={c.dealId} className="unsorted-list__item">
            {renderRow(c)}
          </li>
        ))}
      </ul>
    );
  }
  return <VirtualList items={items} label={label} renderRow={renderRow} onNearEnd={onNearEnd} />;
}

function VirtualList({ items, label, renderRow, onNearEnd }: UnsortedListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  // TanStack Virtual React Compiler bilan mos emas: komponent shunchaki memolashtirilmaydi.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ESTIMATED_ROW_PX,
    overscan: OVERSCAN,
    getItemKey: (i) => items[i]?.dealId ?? i,
  });
  const rows = virtualizer.getVirtualItems();
  const lastIndex = rows.at(-1)?.index ?? -1;

  const nearEndRef = useRef(onNearEnd);
  useEffect(() => {
    nearEndRef.current = onNearEnd;
  });
  useEffect(() => {
    if (lastIndex >= items.length - NEAR_END) nearEndRef.current();
  }, [lastIndex, items.length]);

  return (
    <div ref={scrollRef} className="unsorted-scroll ui-reveal">
      <ul
        className="unsorted-list unsorted-list--virtual"
        aria-label={label}
        style={{ height: virtualizer.getTotalSize() }}
      >
        {rows.map((v) => {
          const card = items[v.index];
          if (!card) return null;
          return (
            <li
              key={v.key}
              ref={virtualizer.measureElement}
              data-index={v.index}
              className="unsorted-list__item unsorted-list__item--virtual"
              style={{ transform: `translateY(${v.start}px)` }}
            >
              {renderRow(card)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
