import { useTranslation } from 'react-i18next';
import { Badge, EmptyState } from '@/ui';
import { formatSum, formatUsd } from '../money';
import type { OrderListItem } from '../types';
import {
  paymentName,
  paymentValue,
  STATUS_TONE,
  statusView,
  useFirms,
  useOrderDate,
} from './format';

export type OrdersTableProps = {
  rows: readonly OrderListItem[];
  selectedId: string | null;
  onOpen: (o: OrderListItem) => void;
  onOpenClient: (o: OrderListItem) => void;
};

/**
 * Buyurtmalar jadvali (manba 04, 2.1): Buyurtma, Mijoz, Tovarlar, Summa, To'lov, Holat. Qator
 * bosilsa — buyurtma oynasi; klaviatura uchun raqam tugma. Mijoz ismi — alohida tugma.
 */
export function OrdersTable({ rows, selectedId, onOpen, onOpenClient }: OrdersTableProps) {
  const { t } = useTranslation('orders');
  const date = useOrderDate();
  const firms = useFirms();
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
              const rest = o.debtUzs ?? o.discountUzs ?? '0.00';
              const view = statusView(o.status);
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
                      aria-label={t('list.openOrder', { id: o.label })}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(o);
                      }}
                    >
                      {o.label}
                    </button>
                    <span className="or-sub">
                      {[
                        date(o.createdAt),
                        o.externalNumber ? t('drawer.sub1c', { n: o.externalNumber }) : null,
                        o.warehouse?.name,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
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
                    <span className="or-sub">{o.seller?.name ?? t('list.shop')}</span>
                  </td>
                  <td>
                    <div className="or-table__items">{o.itemsSummary}</div>
                  </td>
                  <td className="or-num">
                    <b>{formatSum(o.totalUzs)}</b>
                    <span className="or-sub">{formatUsd(o.totalUsd)}</span>
                  </td>
                  <td>
                    {o.payments.map((p, n) => (
                      <div key={n} className="or-pay-line">
                        <span>{paymentName(p, firms)}</span>
                        <b>{paymentValue(p)}</b>
                      </div>
                    ))}
                    {rest !== '0.00' && (
                      <span className="or-pay-rest">
                        {t(o.debtUzs !== undefined ? 'list.debt' : 'list.discount', {
                          sum: formatSum(rest),
                        })}
                      </span>
                    )}
                  </td>
                  <td className="or-status">
                    <Badge tone={STATUS_TONE[view]}>{t(`status.${view}`)}</Badge>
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
