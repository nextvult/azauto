import type { Segment } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { availableQty, type CartLine } from '../draft';
import { IconTrash } from '../icons';
import { formatSum, formatUsd, lineTotal } from '../money';
import type { OrderPreview } from '../types';
import { Stepper } from './Stepper';

export type CartTableProps = {
  segment: Segment;
  cart: readonly CartLine[];
  total: bigint;
  pieces: number;
  /** Server hisobi (4.8.2): qator qoldig'i (`stockOk`). */
  preview: OrderPreview | undefined;
  onQty: (productId: string, qty: number) => void;
  onRemove: (productId: string) => void;
};

/** 3-qadam: buyurtma tarkibi (manba 2.2, 4-qadam). */
export function CartTable({
  segment,
  cart,
  total,
  pieces,
  preview,
  onQty,
  onRemove,
}: CartTableProps) {
  const { t } = useTranslation('orders');
  const wholesale = segment === 'WHOLESALE';
  return (
    <div className="no-block no-cart">
      <div className="no-block__head">
        <h3 className="no-block__name">
          <span className="no-step">3</span>
          {t(wholesale ? 'new.step3Wholesale' : 'new.step3')}
        </h3>
        <span className="no-block__count">{t('new.itemsCount', { count: cart.length })}</span>
      </div>
      <div className="ui-table-scroll no-cart__wrap">
        <table className="ui-table">
          <thead>
            <tr>
              <th scope="col">{t('new.colItem')}</th>
              <th scope="col" className="no-center">
                {t('new.colQty')}
              </th>
              <th scope="col" className="no-num">
                {t('new.colPrice')}
              </th>
              <th scope="col" className="no-num">
                {t('new.colSum')}
              </th>
              <th scope="col" className="no-narrow">
                <span className="ui-visually-hidden">{t('new.remove')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cart.length === 0 ? (
              <tr>
                <td colSpan={5} className="no-cart__empty">
                  {t('new.cartEmpty')}
                </td>
              </tr>
            ) : (
              cart.map((l) => {
                const server = preview?.items.find((i) => i.productId === l.productId);
                const stock = availableQty(server?.available ?? l.available);
                const short = server ? !server.stockOk : !wholesale && l.qty > stock;
                return (
                  <tr key={l.productId}>
                    <td>
                      <div className="no-product__name">{l.name}</div>
                      <div className="no-product__meta">
                        {[l.brand, l.code].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td className="no-center">
                      <Stepper value={l.qty} onChange={(n) => onQty(l.productId, n)} />
                      <div
                        className="no-stock-note"
                        data-low={short || undefined}
                        role={short ? 'alert' : undefined}
                      >
                        {short
                          ? t('new.stockShort', { count: stock })
                          : t(wholesale ? 'new.inStock' : 'new.available', { count: stock })}
                      </div>
                    </td>
                    <td className="no-num">
                      <div className="no-price">
                        <b>{formatSum(l.unitPriceUzs)}</b>
                        {l.discountPercent > 0 && (
                          <>
                            <s>{formatSum(l.listPriceUzs)}</s>
                            <span className="no-pct">−{l.discountPercent}%</span>
                          </>
                        )}
                        {wholesale && (
                          <small>
                            {formatUsd(l.priceUsd)}
                            {l.retailPriceUzs &&
                              ` · ${t('new.retailPrice', { sum: formatSum(l.retailPriceUzs) })}`}
                          </small>
                        )}
                      </div>
                    </td>
                    <td className="no-num">
                      <b>{formatSum(lineTotal(l.qty, l.unitPriceUzs))}</b>
                    </td>
                    <td className="no-narrow">
                      <button
                        type="button"
                        className="ui-icon-button no-remove"
                        aria-label={t('new.removeLabel', { name: l.name })}
                        title={t('new.remove')}
                        onClick={() => onRemove(l.productId)}
                      >
                        <IconTrash />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          <tfoot>
            <tr>
              <td>{t('new.total')}</td>
              <td className="no-center no-num-font">{t('new.pieces', { count: pieces })}</td>
              <td />
              <td className="no-num">{t('drawer.som', { sum: formatSum(total) })}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
