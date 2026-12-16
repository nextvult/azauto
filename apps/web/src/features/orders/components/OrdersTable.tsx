import { useTranslation } from 'react-i18next';
import { Badge, EmptyState } from '@/ui';
import { formatSum, formatUsdShort, orderRemainder, orderTotal } from '../calc';
import type { Order } from '../types';
import { paymentLabel, paymentValue, STATUS_TONE, useOrderDate } from './format';

export type OrdersTableProps = {
  rows: readonly Order[];
  rate: number;
  selectedId: string | null;
  onOpen: (o: Order) => void;
  onOpenClient: (o: Order) => void;
};

/**
 * Buyurtmalar jadvali (maket `#ekran-buyurtmalar .jadval`). Qator bosilsa — tafsilot; klaviatura
 * uchun buyurtma raqami tugma. Mijoz ismi — alohida tugma (qator bosilishiga o'tmaydi).
 */
export function OrdersTable({ rows, rate, selectedId, onOpen, onOpenClient }: OrdersTableProps) {
  const { t } = useTranslation('orders');
  const date = useOrderDate();
  return (
    <div className="ui-table-scroll or-table-wrap">
      <table className="ui-table or-table">
        <thead>
          <tr>
            <th scope="col">{t('list.colOrder')}</th>
            <th scope="col">{t('list.colClient')}</th>
            <th scope="col">{t('list.colItems')}</th>
            <th scope="col" className="or-num">
              {t('list.colSum')}
            </th>
            <th scope="col">{t('list.colPayment')}</th>
            <th scope="col">{t('list.colStatus')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={6}>
                <EmptyState title={t('list.empty')} description={t('list.emptyHint')} />
              </td>
            </tr>
          ) : (
            rows.map((o) => {
              const total = orderTotal(o);
              const rest = orderRemainder(o);
              return (
                <tr
                  key={o.id}
                  data-clickable
                  data-selected={o.id === selectedId || undefined}
                  onClick={() => onOpen(o)}
                >
                  <td>
                    <button
                      type="button"
                      className="or-table__id"
                      aria-label={t('list.openOrder', { id: o.id })}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(o);
                      }}
                    >
                      {o.id}
                    </button>
                    <span className="or-sub">
                      {date(o.createdAt)} · {o.warehouse}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="or-table__client"
                      aria-label={t('list.openClient', { name: o.client.name })}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenClient(o);
                      }}
                    >
                      {o.client.name}
                    </button>
                    <span className="or-sub">{o.seller}</span>
                  </td>
                  <td>
                    <div
                      className="or-table__items"
                      title={t('list.kinds', { count: o.items.length })}
                    >
                      {o.items.map((i, n) => (
                        <span key={n}>
                          {n > 0 && ', '}
                          {i.name} <b>×{i.qty}</b>
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="or-num">
                    <b>{formatSum(total)}</b>
                    <span className="or-sub">{formatUsdShort(total, rate)}</span>
                  </td>
                  <td>
                    {o.payments.map((p, n) => (
                      <div key={n} className="or-pay-line">
                        <span>{paymentLabel(t, p)}</span>
                        <b>{paymentValue(p, rate)}</b>
                      </div>
                    ))}
                    {rest > 0 && (
                      <span className="or-pay-rest">
                        {t(o.mode === 'wholesale' ? 'list.debt' : 'list.discount', {
                          sum: formatSum(rest),
                        })}
                      </span>
                    )}
                  </td>
                  <td className="or-status">
                    <Badge tone={STATUS_TONE[o.status]}>{t(`status.${o.status}`)}</Badge>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
