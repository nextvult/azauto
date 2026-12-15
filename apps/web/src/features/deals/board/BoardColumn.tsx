import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '@/app/preferences';
import { errorMessage } from '@/api/errors';
import { formatMoney, formatNumber } from '@/lib/format';
import { Button, ErrorState, Spinner } from '@/ui';
import type { BoardColumnBlock, BoardFilters } from '../types';
import { flattenCards } from './cache';
import { CardList } from './CardList';
import { useColumnPages, useOldColumnPages } from './queries';

/** Backend maydoni `sumUzs` — API shartnomasi bo'yicha so'mda (1.6.1). */
const SUM_CURRENCY = 'UZS';

type ListProps = {
  column: string;
  title: string;
  filters: BoardFilters;
  block: BoardColumnBlock;
  boardUpdatedAt: number;
};

/** Ochilgan ustun: birinchi sahifa board'dan (`initialData`), keyingilari kursor bilan. */
function ExpandedList({ column, title, filters, block, boardUpdatedAt }: ListProps) {
  const q = useColumnPages(column, filters, block, boardUpdatedAt);
  const cards = useMemo(() => flattenCards(q.data?.pages), [q.data]);
  const requested = useRef(false);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = q;
  useEffect(() => {
    // Foydalanuvchi «Yana» ni bosgani uchun ochildi: birinchi keyingi sahifa darhol so'raladi.
    if (requested.current || !hasNextPage) return;
    requested.current = true;
    void fetchNextPage();
  }, [hasNextPage, fetchNextPage]);
  return (
    <>
      <CardList
        cards={cards}
        column={column}
        label={title}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
      />
      {q.isError && !isFetchingNextPage && (
        <ErrorState message={errorMessage(q.error)} onRetry={() => void fetchNextPage()} />
      )}
    </>
  );
}

function OldList({ column, title, filters }: Omit<ListProps, 'block' | 'boardUpdatedAt'>) {
  const { t } = useTranslation('deals');
  const q = useOldColumnPages(column, filters);
  const cards = useMemo(() => flattenCards(q.data?.pages), [q.data]);
  if (q.isPending) return <Spinner size="sm" label={t('column.loading')} />;
  if (q.isError)
    return <ErrorState message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  return (
    <CardList
      cards={cards}
      column={column}
      label={t('column.oldList', { stage: title })}
      hasNextPage={q.hasNextPage}
      isFetchingNextPage={q.isFetchingNextPage}
      fetchNextPage={q.fetchNextPage}
    />
  );
}

export type BoardColumnProps = ListProps & {
  /** Bosqich rangi (Sozlamalar → Voronka), yopilgan ustunlarda yo'q. */
  color?: string;
  dropProps: object;
  isOver: boolean;
};

export function BoardColumn(p: BoardColumnProps) {
  const { t } = useTranslation('deals');
  const { locale } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const { block, column, title } = p;
  const style = p.color ? ({ '--stage-color': p.color } as CSSProperties) : undefined;

  return (
    <section
      className="deal-column"
      aria-label={title}
      data-over={p.isOver || undefined}
      style={style}
      {...p.dropProps}
    >
      <header className="deal-column-head">
        <h2>{title}</h2>
        <p className="deal-column-stats">
          <span aria-label={t('column.countLabel', { count: block.count })}>
            {formatNumber(block.count, locale)}
          </span>
          <span aria-label={t('column.sumLabel')}>
            {formatMoney(block.sumUzs, { locale, currency: SUM_CURRENCY })}
          </span>
        </p>
      </header>
      {expanded ? (
        <ExpandedList {...p} />
      ) : (
        <CardList
          cards={block.items}
          column={column}
          label={title}
          hasNextPage={block.nextCursor !== null}
          isFetchingNextPage={false}
          fetchNextPage={() => setExpanded(true)}
        />
      )}
      {block.items.length === 0 && block.oldCount === 0 && (
        <p className="deal-column-empty">{t('column.empty')}</p>
      )}
      {block.oldCount > 0 &&
        (showOld ? (
          <OldList column={column} title={title} filters={p.filters} />
        ) : (
          <Button variant="ghost" onClick={() => setShowOld(true)}>
            {t('column.old', { count: block.oldCount })}
          </Button>
        ))}
    </section>
  );
}
