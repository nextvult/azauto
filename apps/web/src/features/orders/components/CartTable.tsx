import { useTranslation } from 'react-i18next';
import { formatSum, totalStock } from '../calc';
import type { CartLine } from '../draft';
import { IconTrash } from '../icons';
import type { OrderMode, Product } from '../types';
import { Stepper } from './Stepper';

export type CartTableProps = {
  mode: OrderMode;
  cart: CartLine[];
  byId: ReadonlyMap<string, Product>;
  total: number;
  pieces: number;
  onQty: (id: string, qty: number) => void;
  onRemove: (id: string) => void;
};

/** 3-qadam: buyurtma tarkibi (maket `.nb-savat`). */
export function CartTable({ mode, cart, byId, total, pieces, onQty, onRemove }: CartTableProps) {
  const { t } = useTranslation('orders');
  const wholesale = mode === 'wholesale';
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
                const p = byId.get(l.id);
                if (!p) return null;
                const stock = totalStock(p);
                const low = wholesale ? l.qty > stock : stock - l.qty <= 1;
                return (
                  <tr key={l.id}>
                    <td>
                      <div className="no-product__name">{p.name}</div>
                      <div className="no-product__meta">{`${p.brand} · ${p.code}`}</div>
                    </td>
                    <td className="no-center">
                      <Stepper value={l.qty} onChange={(n) => onQty(l.id, n)} />
                      <div
                        className="no-stock-note"
                        data-low={low || undefined}
                        title={wholesale && low ? t('new.overStock') : undefined}
                      >
                        {t(wholesale ? 'new.inStock' : 'new.available', { count: stock })}
                      </div>
                    </td>
                    <td className="no-num">
                      <div className="no-price">
                        <b>{formatSum(p.price)}</b>
                        {wholesale ? (
                          <small>
                            {t('new.usdRetail', {
                              usd: (p.usd ?? 0).toFixed(2),
                              sum: formatSum(p.retail ?? 0),
                            })}
                          </small>
                        ) : (
                          p.oldPrice && (
                            <>
                              <s>{formatSum(p.oldPrice)}</s>
                              <span className="no-pct">
                                −{Math.round((1 - p.price / p.oldPrice) * 100)}%
                              </span>
                            </>
                          )
                        )}
                      </div>
                    </td>
                    <td className="no-num">
                      <b>{formatSum(p.price * l.qty)}</b>
                    </td>
                    <td className="no-narrow">
                      <button
                        type="button"
                        className="ui-icon-button no-remove"
                        aria-label={t('new.remove')}
                        title={t('new.remove')}
                        onClick={() => onRemove(l.id)}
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
