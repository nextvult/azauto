import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ErrorState, Spinner } from '@/ui';
import { fetchMyOrders } from '../api';
import { SignInPrompt } from '../components/SignInPrompt';
import { useShop } from '../context';
import { dateTime, usd, uzs } from '../format';
import { shopfrontKeys } from '../keys';
import { Link } from '../router';
import { isAuthRequired, useErrorText } from '../session';
import { useShopLocale } from '../useShopLocale';

/** Mening buyurtmalarim (8.3.6): oxirgi 50 ta. */
export default function OrdersPage() {
  const { t } = useTranslation('shopfront');
  const locale = useShopLocale();
  const { session } = useShop();
  const errorText = useErrorText();
  const q = useQuery({
    queryKey: shopfrontKeys.orders,
    queryFn: ({ signal }) => fetchMyOrders(signal),
    enabled: session.signedIn,
  });
  if (!session.signedIn || isAuthRequired(q.error)) return <SignInPrompt next="orders" />;
  if (q.isPending) return <Spinner label={t('loading')} />;
  if (q.isError)
    return <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} />;
  if (!q.data.length)
    return (
      <p className="sf-empty" role="status">
        {t('orders.empty')}
      </p>
    );
  return (
    <ul className="sf-lines">
      {q.data.map((o) => (
        <li key={o.id} className="sf-line">
          <div className="sf-line-main">
            <Link to={`orders/${o.id}`} className="sf-strong">
              {t('orders.number', { number: o.number })}
            </Link>
            <span className="sf-muted sf-small">{dateTime(o.createdAt, locale)}</span>
          </div>
          <span className="sf-status" data-status={o.status}>
            {t(`status.${o.status}`)}
          </span>
          <span>
            {session.wholesale && o.totalUsd ? usd(o.totalUsd, locale) : uzs(o.totalUzs, locale)}
          </span>
        </li>
      ))}
    </ul>
  );
}
