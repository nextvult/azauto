import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/errors';
import { Button, ErrorState, Spinner } from '@/ui';
import { cancelMyOrder, fetchMyOrder } from '../api';
import { SignInPrompt } from '../components/SignInPrompt';
import { useShop } from '../context';
import { dateTime, usd, uzs } from '../format';
import { shopfrontKeys } from '../keys';
import { isAuthRequired, useErrorText } from '../session';
import { useShopLocale } from '../useShopLocale';

/** Bitta buyurtma (8.3.6); `NEW` bo'lsa bekor qilish mumkin. */
export default function OrderPage({ id }: { id: string }) {
  const { t } = useTranslation('shopfront');
  const locale = useShopLocale();
  const qc = useQueryClient();
  const { session, config } = useShop();
  const errorText = useErrorText();
  const [cancelError, setCancelError] = useState<{ text: string; phone: string | null } | null>(
    null,
  );
  const q = useQuery({
    queryKey: shopfrontKeys.order(id),
    queryFn: ({ signal }) => fetchMyOrder(id, signal),
    enabled: session.signedIn,
  });
  const cancel = useMutation({
    mutationFn: () => cancelMyOrder(id),
    onSuccess: (o) => {
      setCancelError(null);
      qc.setQueryData(shopfrontKeys.order(id), o);
      void qc.invalidateQueries({ queryKey: shopfrontKeys.orders });
    },
    onError: (e) => {
      if (isApiError(e) && e.code === 'SHOP_ORDER_CANNOT_CANCEL') {
        const d = e.details as { contactPhone?: unknown } | undefined;
        const phone = typeof d?.contactPhone === 'string' ? d.contactPhone : config.contacts.phone;
        setCancelError({ text: t('orders.cannotCancel'), phone });
        void qc.invalidateQueries({ queryKey: shopfrontKeys.order(id) });
      } else setCancelError({ text: errorText(e), phone: null });
    },
  });

  if (!session.signedIn || isAuthRequired(q.error)) return <SignInPrompt next={`orders/${id}`} />;
  if (q.isPending) return <Spinner label={t('loading')} />;
  if (q.isError)
    return <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} />;
  const o = q.data;
  const method = config.deliveryMethods.find((m) => m.code === o.delivery.method) ?? null;
  const methodName = method ? (locale === 'ru' ? method.nameRu : method.nameUz) : o.delivery.method;

  return (
    <article className="sf-panel sf-stack" aria-labelledby="sf-order">
      <h2 id="sf-order">{t('orders.number', { number: o.number })}</h2>
      <p className="sf-row">
        <span className="sf-status" data-status={o.status}>
          {t(`status.${o.status}`)}
        </span>
        <span className="sf-muted">{dateTime(o.createdAt, locale)}</span>
      </p>
      <ul className="sf-lines">
        {o.items.map((i) => (
          <li key={i.productId} className="sf-line">
            <span className="sf-line-main">{i.name}</span>
            <span>× {i.qty}</span>
            <span>
              {session.wholesale && i.unitPriceUsd
                ? usd(i.unitPriceUsd, locale)
                : uzs(i.unitPriceUzs, locale)}
            </span>
          </li>
        ))}
      </ul>
      <p className="sf-total">
        {t('cart.total')}:{' '}
        <strong>
          {session.wholesale && o.totalUsd
            ? `${usd(o.totalUsd, locale)} ≈ ${uzs(o.totalUzs, locale)}`
            : uzs(o.totalUzs, locale)}
        </strong>
      </p>
      <dl className="sf-props">
        <div>
          <dt>{t('checkout.method')}</dt>
          <dd>{methodName}</dd>
        </div>
        {o.delivery.address && (
          <div>
            <dt>{t('checkout.address')}</dt>
            <dd>{o.delivery.address}</dd>
          </div>
        )}
        {o.comment && (
          <div>
            <dt>{t('checkout.comment')}</dt>
            <dd>{o.comment}</dd>
          </div>
        )}
      </dl>
      {cancelError && (
        <p className="sf-error" role="alert">
          {cancelError.text}{' '}
          {cancelError.phone && <a href={`tel:${cancelError.phone}`}>{cancelError.phone}</a>}
        </p>
      )}
      {o.status === 'NEW' && (
        <Button variant="danger-ghost" loading={cancel.isPending} onClick={() => cancel.mutate()}>
          {t('orders.cancel')}
        </Button>
      )}
    </article>
  );
}
