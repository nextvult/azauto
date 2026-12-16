import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/ui';
import { Ico, type IcoName } from '../icons';
import { groupItems, money } from '../search';
import type { CatalogData, CatalogGroup, CatalogItem, OeLink } from '../types';

const GROUP_ICON: Record<CatalogGroup, IcoName> = { own: 'katalog', factory: 'baza', erp: 'quti' };

export function StockCell({ stock }: { stock: number }) {
  const { t } = useTranslation('catalog');
  return stock > 0 ? (
    <span>{t('results.pcs', { count: stock })}</span>
  ) : (
    <Badge tone="danger">{t('results.outOfStock')}</Badge>
  );
}

type Props = {
  data: CatalogData;
  items: CatalogItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  oeLink: OeLink | undefined;
};

/** «2. Natijalar» (maket: uch guruhli jadval, qator bosilsa tafsilot o'ngda). */
export function ResultsSection({ data, items, selectedId, onSelect, oeLink }: Props) {
  const { t } = useTranslation('catalog');
  const groups = groupItems(items);
  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(id);
    }
  };
  return (
    <section className="ct-section" aria-labelledby="ct-results-title">
      <div className="ct-section__head">
        <span className="ct-section__icon">
          <Ico name="katalog" />
        </span>
        <div className="ct-section__title">
          <h3 id="ct-results-title">
            {t('results.title')} <Badge>{items.length}</Badge>
          </h3>
          <p>{t('results.description')}</p>
        </div>
      </div>
      <div className="ct-table-wrap">
        <table className="ct-table">
          <caption className="ui-visually-hidden">{t('results.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('results.code')}</th>
              <th scope="col">{t('results.brand')}</th>
              <th scope="col">{t('results.fits')}</th>
              <th scope="col">{t('results.axle')}</th>
              <th scope="col" className="ct-num">
                {t('results.stock')}
              </th>
              <th scope="col" className="ct-num">
                {t('results.price')}
              </th>
            </tr>
          </thead>
          {groups.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={6}>
                  <div className="ct-empty" role="status">
                    <h3>{t('results.emptyTitle')}</h3>
                    <p>{t('results.emptyText')}</p>
                  </div>
                </td>
              </tr>
            </tbody>
          ) : (
            groups.map(([group, list]) => (
              <tbody key={group}>
                <tr className="ct-group">
                  <th colSpan={6} scope="rowgroup">
                    <Ico name={GROUP_ICON[group]} />
                    {t(`group.${group}`)} <Badge>{list.length}</Badge>
                    <small>{t(`group.${group}Hint`)}</small>
                  </th>
                </tr>
                {list.map((item) => (
                  <tr
                    key={item.id}
                    className="ct-row"
                    tabIndex={0}
                    aria-selected={item.id === selectedId}
                    onClick={() => onSelect(item.id)}
                    onKeyDown={(e) => onKey(e, item.id)}
                  >
                    <td>
                      <div className="ct-code">{item.code}</div>
                      <div className="ct-small">{t(`group.${item.group}Kind`)}</div>
                    </td>
                    <td>{item.brand}</td>
                    <td className="ct-fits">{item.fits}</td>
                    <td>{t(`axle.${item.axle}`)}</td>
                    <td className="ct-num">
                      <StockCell stock={item.stock} />
                    </td>
                    <td className="ct-num">{money(item.price)}</td>
                  </tr>
                ))}
              </tbody>
            ))
          )}
        </table>
      </div>
      <div className="ct-section__foot">
        <span>
          {t('results.total')} <b>{money(data.total)}</b> {t('results.rowsUnit')}
        </span>
        <span>
          {t('results.transliterated')}{' '}
          <b>
            {money(data.transliterated)} / {money(data.total)}
          </b>
        </span>
        {oeLink && (
          <Badge tone="info">
            <Ico name="tahrir" />
            {t('results.oeLink', oeLink)}
          </Badge>
        )}
      </div>
    </section>
  );
}
