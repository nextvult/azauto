import { useTranslation } from 'react-i18next';
import { Badge, EmptyState, Table, type TableColumn } from '@/ui';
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
  onOpen: (o: OrderListItem) => void;
  onOpenClient: (o: OrderListItem) => void;
};

/**
 * Buyurtmalar jadvali (manba 04, 2.1): Buyurtma, Mijoz, Tovarlar, Summa, To'lov, Holat. Qator
 * bosilsa — buyurtma oynasi; klaviatura uchun raqam tugma. Mijoz ismi — alohida tugma. Telefonda
 * qator-kartochka: buyurtma, summa va holat ko'rinadi (dizayn tadqiqoti §5).
 */
export function OrdersTable({ rows, onOpen, onOpenClient }: OrdersTableProps) {
  const { t } = useTranslation('orders');
  const date = useOrderDate();
  const firms = useFirms();
  const columns: TableColumn<OrderListItem>[] = [
    {
      key: 'order',
      header: t('list.colOrder'),
      primary: true,
      cell: (o) => (
        <>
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
        </>
      ),
    },
    {
      key: 'client',
      header: t('list.colClient'),
      cell: (o) => (
        <>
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
        </>
      ),
    },
    {
      key: 'items',
      header: t('list.colItems'),
      hideOnMobile: true,
      cell: (o) => <div className="or-table__items">{o.itemsSummary}</div>,
    },
    {
      key: 'sum',
      header: t('list.colSum'),
      align: 'end',
      cell: (o) => (
        <>
          <b>{formatSum(o.totalUzs)}</b>
          <span className="or-sub">{formatUsd(o.totalUsd)}</span>
        </>
      ),
    },
    {
      key: 'payment',
      header: t('list.colPayment'),
      hideOnMobile: true,
      cell: (o) => {
        const rest = o.debtUzs ?? o.discountUzs ?? '0.00';
        return (
          <>
            {o.payments.map((p, n) => (
              <div key={n} className="or-pay-line">
                <span className="or-pay-line__name">{paymentName(p, firms)}</span>
                <span className="or-pay-line__sum">{paymentValue(p)}</span>
              </div>
            ))}
            {rest !== '0.00' && (
              <span className="or-pay-rest">
                {t(o.debtUzs !== undefined ? 'list.debt' : 'list.discount', {
                  sum: formatSum(rest),
                })}
              </span>
            )}
          </>
        );
      },
    },
    {
      key: 'status',
      header: t('list.colStatus'),
      cell: (o) => {
        const view = statusView(o.status);
        return (
          <Badge dot tone={STATUS_TONE[view]}>
            {t(`status.${view}`)}
          </Badge>
        );
      },
    },
  ];
  return (
    <div className="or-table">
      <Table
        mobile="cards"
        aria-label={t('title')}
        columns={columns}
        rows={rows}
        rowKey={(o) => o.id}
        onRowClick={onOpen}
        empty={<EmptyState title={t('list.empty')} />}
      />
    </div>
  );
}
