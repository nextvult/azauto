import type { KeyboardEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, EmptyState } from '@/ui';
import {
  money,
  PAGE_SIZE,
  pageButtons,
  stockLevel,
  usd,
  type ProductSort,
  type SortKey,
} from '../filter';
import { Ico } from '../icons';
import type { Product } from '../types';

export function StockMark({ stock }: { stock: number }) {
  const level = stockLevel(stock);
  if (level === 'ok') return <span>{stock}</span>;
  return (
    <Badge dot tone={level === 'out' ? 'danger' : 'warning'}>
      {stock}
    </Badge>
  );
}

type Props = {
  /** Filtrlangan va saralangan hamma qator (sahifa shu yerda kesiladi). */
  rows: Product[];
  selected: string | null;
  onOpen: (p: Product) => void;
  page: number;
  onPage: (n: number) => void;
  sort: ProductSort;
  onSort: (key: SortKey) => void;
  /** Oyoqdagi baza xulosasi (son yonida). */
  summary?: ReactNode;
};

/** «Tovarlar ro'yxati» bo'limi (maket `.table.table-zich` + oyoq: son, legenda, sahifalar). */
export function ProductsTable({
  rows,
  selected,
  onOpen,
  page,
  onPage,
  sort,
  onSort,
  summary,
}: Props) {
  const { t } = useTranslation('products');
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const shown = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const head = (key: SortKey, label: string, num = false) => {
    const active = sort.key === key;
    return (
      <th
        scope="col"
        className={num ? 'pd-num' : undefined}
        aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <button type="button" className="pd-sort" onClick={() => onSort(key)}>
          {label}
          <span aria-hidden="true">{active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}</span>
        </button>
      </th>
    );
  };
  const onKey = (e: KeyboardEvent, p: Product) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen(p);
    }
  };
  return (
    <section className="pd-section" aria-label={t('list.title')}>
      <div className="ui-table-scroll pd-table-wrap">
        <table className="pd-table">
          <caption className="ui-visually-hidden">{t('list.caption')}</caption>
          <thead>
            <tr>
              {head('code', t('list.code'))}
              {head('name', t('list.name'))}
              {head('brand', t('list.brand'))}
              <th scope="col">{t('list.fits')}</th>
              {head('stock', t('list.stock'), true)}
              {head('price', t('list.price'), true)}
              {head('wholesaleUsd', t('list.wholesale'), true)}
              <th scope="col">{t('list.catalogNo')}</th>
              <th scope="col">{t('list.updated')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9}>
                  <EmptyState title={t('list.emptyTitle')} />
                </td>
              </tr>
            ) : (
              shown.map((p) => (
                <tr
                  key={p.code}
                  className="pd-row"
                  tabIndex={0}
                  data-selected={p.code === selected || undefined}
                  onClick={() => onOpen(p)}
                  onKeyDown={(e) => onKey(e, p)}
                >
                  <td className="pd-narrow pd-c-code">
                    <span className="pd-code">{p.code}</span>
                  </td>
                  <td className="pd-name pd-c-name">{p.name}</td>
                  <td className="pd-c-brand">{p.brand}</td>
                  <td className="pd-muted pd-fits pd-c-hide">{p.fits}</td>
                  <td className="pd-num pd-c-stock">
                    <StockMark stock={p.stock} />
                  </td>
                  <td className="pd-num pd-c-price">{money(p.price)}</td>
                  <td className="pd-num pd-c-hide">{usd(p.wholesaleUsd)}</td>
                  <td className="pd-c-hide">
                    {p.catalogNo ? (
                      <span className="pd-catalog">
                        <Ico name="havola" />
                        {p.catalogNo}
                      </span>
                    ) : (
                      <span className="pd-muted" title={t('list.notLinked')}>
                        —
                      </span>
                    )}
                  </td>
                  <td className="pd-muted pd-narrow pd-tnum pd-c-hide">{p.updated}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="pd-section__foot">
        <div className="pd-foot-left">
          <span className="pd-count">
            {t('list.count', {
              from: rows.length ? (current - 1) * PAGE_SIZE + 1 : 0,
              to: (current - 1) * PAGE_SIZE + shown.length,
              total: money(rows.length),
            })}
          </span>
          {summary}
        </div>
        <nav className="pd-pages" aria-label={t('list.pages')}>
          {pageButtons(pageCount, current).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} className="pd-gap" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                aria-current={n === current ? 'page' : undefined}
                aria-label={t('list.pageLabel', { page: n })}
                onClick={() => onPage(n)}
              >
                {n}
              </button>
            ),
          )}
        </nav>
      </div>
    </section>
  );
}
