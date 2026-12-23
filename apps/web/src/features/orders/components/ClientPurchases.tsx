import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { usePermission } from '@/auth/usePermission';
import { Badge, Button, EmptyState, ErrorState, SkeletonList } from '@/ui';
import { formatSum } from '../money';
import { useClientPurchases } from '../queries';
import { STATUS_TONE, statusView, useOrderDate } from './format';
import '../purchases.css';

/**
 * Mijoz kartasidagi «Xaridlar» (tz/06 4.16.1; manba 04: «mijozning barcha buyurtmalari — raqami,
 * holati, sanasi, tovarlari, summasi, to'langani — va saqlangan takliflari»). Kartaga `app/`
 * qatlamidagi `orders` sloti orqali ulanadi (F.3.1).
 */
export function ClientPurchases({ clientId }: { clientId: string }) {
  const { t } = useTranslation('orders');
  const date = useOrderDate();
  const canOpen = usePermission('orders.create');
  const q = useClientPurchases(clientId);

  if (q.isPending) return <SkeletonList rows={4} avatar={false} label={t('purchases.title')} />;
  if (q.isError) {
    return (
      <ErrorState
        message={errorMessage(q.error)}
        requestId={isApiError(q.error) ? q.error.requestId : undefined}
        onRetry={() => void q.refetch()}
      />
    );
  }

  const first = q.data.pages[0];
  const summary = first?.summary;
  const quotes = first?.quotes ?? [];
  const orders = q.data.pages.flatMap((p) => p.orders.items);
  const hasDebt = !!summary && Number(summary.debtUzs) > 0;

  return (
    <section className="or-purchases" aria-labelledby="or-purchases-title">
      <h3 id="or-purchases-title" className="or-purchases__title">
        {t('purchases.title')}
      </h3>
      {summary && (
        <dl className="or-purchases__summary">
          <div>
            <dt>{t('purchases.count')}</dt>
            <dd>{summary.count}</dd>
          </div>
          <div>
            <dt>{t('purchases.sum')}</dt>
            <dd className="or-purchases__num">{formatSum(summary.sumUzs)}</dd>
          </div>
          <div>
            <dt>{t('purchases.last')}</dt>
            <dd>{summary.lastPurchaseAt ? date(summary.lastPurchaseAt, 'date') : '—'}</dd>
          </div>
          {hasDebt && (
            <div data-tone="danger">
              <dt>{t('purchases.debt')}</dt>
              <dd className="or-purchases__num">{formatSum(summary.debtUzs)}</dd>
            </div>
          )}
        </dl>
      )}

      <h4 className="or-purchases__sub">{t('purchases.orders')}</h4>
      {orders.length === 0 ? (
        <EmptyState title={t('purchases.empty')} />
      ) : (
        <ul className="or-purchases__list">
          {orders.map((o) => {
            const view = statusView(o.status);
            return (
              <li key={o.id} className="or-purchases__row">
                <div className="or-purchases__head">
                  {canOpen ? (
                    <Link to="/orders" state={{ open: o.id }} className="or-purchases__label">
                      {o.label}
                    </Link>
                  ) : (
                    <span className="or-purchases__label">{o.label}</span>
                  )}
                  <Badge dot tone={STATUS_TONE[view]}>
                    {t(`status.${view}`)}
                  </Badge>
                </div>
                <div className="or-purchases__items">{o.itemsSummary}</div>
                <div className="or-purchases__meta">
                  <span>{date(o.createdAt, 'date')}</span>
                  <span className="or-purchases__num">
                    {t('purchases.paidOf', {
                      paid: formatSum(o.acceptedUzs),
                      total: formatSum(o.totalUzs),
                    })}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {q.hasNextPage && (
        <Button
          size="sm"
          variant="ghost"
          loading={q.isFetchingNextPage}
          onClick={() => void q.fetchNextPage()}
        >
          {t('purchases.more')}
        </Button>
      )}

      {quotes.length > 0 && (
        <>
          <h4 className="or-purchases__sub">{t('purchases.quotes')}</h4>
          <ul className="or-purchases__list">
            {quotes.map((x) => (
              <li key={x.id} className="or-purchases__row">
                <div className="or-purchases__meta">
                  <span>{date(x.createdAt, 'date')}</span>
                  <span className="or-purchases__num">{formatSum(x.totalUzs)}</span>
                </div>
                <div className="or-purchases__items">
                  {t('purchases.quoteItems', { count: x.itemsCount })}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
