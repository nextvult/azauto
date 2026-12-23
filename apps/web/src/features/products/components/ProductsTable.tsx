import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/ui';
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
import type { Product, ProductsData } from '../types';

export function StockMark({ stock }: { stock: number }) {
  const level = stockLevel(stock);
  if (level === 'ok') return <span>{stock}</span>;
  return (
    <span className="pd-dot">
      <Badge tone={level === 'out' ? 'danger' : 'warning'}>{stock}</Badge>
    </span>
  );
}

type Props = {
  data: ProductsData;
  /** Filtrlangan va saralangan hamma qator (sahifa shu yerda kesiladi). */
  rows: Product[];
  selected: string | null;
  onOpen: (p: Product) => void;
  page: number;
  onPage: (n: number) => void;
  sort: ProductSort;
  onSort: (key: SortKey) => void;
};

/** «Tovarlar ro'yxati» bo'limi (maket `.table.table-zich` + oyoq: son, legenda, sahifalar). */
export function ProductsTable({ data, rows, selected, onOpen, page, onPage, sort, onSort }: Props) {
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
    <section className="pd-section" aria-labelledby="pd-list-title">
      <div className="pd-section__head">
        <span className="pd-section__icon">
          <Ico name="quti" />
        </span>
        <div className="pd-section__title">
          <h3 id="pd-list-title">
            {t('list.title')} <Badge>{money(data.total)}</Badge>
          </h3>
          <p>{t('list.description')}</p>
        </div>
      </div>
      <div className="pd-table-wrap">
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
                  <div className="pd-empty" role="status">
                    <h3>{t('list.emptyTitle')}</h3>
                    <p>{t('list.emptyText')}</p>
                  </div>
                </td>
              </tr>
            ) : (
              shown.map((p) => (
                <tr
                  key={p.code}
                  className="pd-row"
                  tabIndex={0}
                  aria-selected={p.code === selected}
                  onClick={() => onOpen(p)}
                  onKeyDown={(e) => onKey(e, p)}
                >
                  <td className="pd-narrow">
                    <span className="pd-code">{p.code}</span>
                  </td>
                  <td className="pd-name">{p.name}</td>
                  <td>{p.brand}</td>
                  <td className="pd-muted pd-fits">{p.fits}</td>
                  <td className="pd-num">
                    <StockMark stock={p.stock} />
                  </td>
                  <td className="pd-num">{money(p.price)}</td>
                  <td className="pd-num">{usd(p.wholesaleUsd)}</td>
                  <td>
                    {p.catalogNo ? (
                      <Badge>
                        <Ico name="havola" />
                        {p.catalogNo}
                      </Badge>
                    ) : (
                      <Badge variant="outline">{t('list.notLinked')}</Badge>
                    )}
                  </td>
                  <td className="pd-muted pd-narrow">{p.updated}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="pd-section__foot">
        <div className="pd-foot-left">
          <span>
            {t('list.count', {
              from: rows.length ? (current - 1) * PAGE_SIZE + 1 : 0,
              to: (current - 1) * PAGE_SIZE + shown.length,
              total: money(rows.length),
            })}
          </span>
          <span className="pd-legend">
            <span data-tone="danger">{t('list.legendOut')}</span>
            <span data-tone="warning">{t('list.legendLow')}</span>
          </span>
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
