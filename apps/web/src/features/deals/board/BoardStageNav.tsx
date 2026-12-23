import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

export type BoardStageNavItem = {
  id: string;
  title: string;
  color?: string | undefined;
  count: number;
};

export type BoardStageNavProps = {
  items: readonly BoardStageNavItem[];
  /** Doska o'rami: ichidagi `.deal-board` aylantiriladi. */
  rootRef: RefObject<HTMLElement | null>;
};

/**
 * Telefonda (F.14.4) doska tepasidagi bosqichlar qatori: har ustun to'liq kenglikda, bu qator
 * qaysi ustunda turganini ko'rsatadi va bosilsa o'sha ustunga suradi (gorizontal chiplar).
 */
export function BoardStageNav({ items, rootRef }: BoardStageNavProps) {
  const { t } = useTranslation('deals');
  const [active, setActive] = useState(0);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const board = rootRef.current?.querySelector<HTMLElement>('.deal-board');
    if (!board) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const first = board.firstElementChild as HTMLElement | null;
        const step = first ? first.offsetWidth : board.clientWidth;
        if (step > 0) setActive(Math.round(board.scrollLeft / step));
      });
    };
    board.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      board.removeEventListener('scroll', onScroll);
    };
  }, [rootRef, items.length]);

  // Tanlangan chip ko'rinishda tursin.
  useEffect(() => {
    const nav = navRef.current;
    const chip = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!nav || !chip) return;
    const n = nav.getBoundingClientRect();
    const c = chip.getBoundingClientRect();
    if (c.left < n.left) nav.scrollLeft -= n.left - c.left + 8;
    else if (c.right > n.right) nav.scrollLeft += c.right - n.right + 8;
  }, [active]);

  const go = (i: number) => {
    const board = rootRef.current?.querySelector<HTMLElement>('.deal-board');
    const col = board?.children[i] as HTMLElement | undefined;
    if (!board || !col) return;
    const left =
      board.scrollLeft + col.getBoundingClientRect().left - board.getBoundingClientRect().left;
    board.scrollTo?.({ left, behavior: 'smooth' });
    setActive(i);
  };

  if (items.length < 2) return null;
  return (
    <nav ref={navRef} className="deal-stage-nav" aria-label={t('board.stages')}>
      {items.map((s, i) => (
        <button
          key={s.id}
          type="button"
          className="deal-stage-nav__item"
          aria-current={i === active ? 'true' : undefined}
          style={s.color ? ({ '--stage-color': s.color } as CSSProperties) : undefined}
          onClick={() => go(i)}
        >
          <span className="deal-column-dot" aria-hidden="true" />
          {s.title}
          <span className="deal-stage-nav__count">{s.count}</span>
        </button>
      ))}
    </nav>
  );
}
