import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, toast } from '@/ui';
import { money, stockLevel, usd } from '../filter';
import { Ico } from '../icons';
import type { Product, ProductsData } from '../types';

export function StockMark({ stock }: { stock: number }) {
  const level = stockLevel(stock);
  if (level === 'ok') return <span>{stock}</span>;
  return (
    <span className="pr-dot">
      <Badge tone={level === 'out' ? 'danger' : 'warning'}>{stock}</Badge>
    </span>
  );
}

/** Maketdagi sahifalash: 1 2 3 … oxirgi. */
function pageButtons(count: number): (number | null)[] {
  return count <= 5 ? Array.from({ length: count }, (_, i) => i + 1) : [1, 2, 3, null, count];
}

type Props = {
  data: ProductsData;
  rows: Product[];
  selected: string | null;
  onOpen: (p: Product) => void;
  page: number;
  onPage: (n: number) => void;
};

/** «Tovarlar ro'yxati» bo'limi (maket `.table.table-zich` + oyoq: son, legenda, sahifalar). */
export function ProductsTable({ data, rows, selected, onOpen, page, onPage }: Props) {
  const { t } = useTranslation('products');
  const onKey = (e: KeyboardEvent, p: Product) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onOpen(p);
    }
  };
  return (
    <section className="pr-section" aria-labelledby="pr-list-title">
      <div className="pr-section__head">
        <span className="pr-section__icon">
          <Ico name="quti" />
        </span>
        <div className="pr-section__title">
          <h3 id="pr-list-title">
            {t('list.title')} <Badge>{money(data.total)}</Badge>
          </h3>
          <p>{t('list.description')}</p>
        </div>
      </div>
      <div className="pr-table-wrap">
        <table className="pr-table">
          <caption className="ui-visually-hidden">{t('list.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('list.code')}</th>
              <th scope="col">{t('list.name')}</th>
              <th scope="col">{t('list.brand')}</th>
              <th scope="col">{t('list.fits')}</th>
              <th scope="col" className="pr-num">
                {t('list.stock')}
              </th>
              <th scope="col" className="pr-num">
                {t('list.price')}
              </th>
              <th scope="col" className="pr-num">
                {t('list.wholesale')}
              </th>
              <th scope="col">{t('list.catalogNo')}</th>
              <th scope="col">{t('list.updated')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9}>
                  <div className="pr-empty" role="status">
                    <h3>{t('list.emptyTitle')}</h3>
                    <p>{t('list.emptyText')}</p>
                  </div>
                </td>
              </tr>
            ) : (
              rows.map((p) => (
                <tr
                  key={p.code}
                  className="pr-row"
                  tabIndex={0}
                  aria-selected={p.code === selected}
                  onClick={() => onOpen(p)}
                  onKeyDown={(e) => onKey(e, p)}
                >
                  <td className="pr-narrow">
                    <span className="pr-code">{p.code}</span>
                  </td>
                  <td className="pr-name">{p.name}</td>
                  <td>{p.brand}</td>
                  <td className="pr-muted pr-fits">{p.fits}</td>
                  <td className="pr-num">
                    <StockMark stock={p.stock} />
                  </td>
                  <td className="pr-num">{money(p.price)}</td>
                  <td className="pr-num">{usd(p.wholesaleUsd)}</td>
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
                  <td className="pr-muted pr-narrow">{p.updated}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="pr-section__foot">
        <div className="pr-foot-left">
          <span>{t('list.count', { shown: rows.length, total: money(data.total) })}</span>
          <span className="pr-legend">
            <span data-tone="danger">{t('list.legendOut')}</span>
            <span data-tone="warning">{t('list.legendLow')}</span>
          </span>
        </div>
        <nav className="pr-pages" aria-label={t('list.pages')}>
          {pageButtons(data.pageCount).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} className="pr-gap" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                aria-current={n === page ? 'page' : undefined}
                onClick={() => {
                  onPage(n);
                  toast.info(t('list.pageShown', { page: n }));
                }}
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
