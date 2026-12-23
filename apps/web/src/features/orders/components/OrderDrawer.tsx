import { WHOLESALE_STAGES } from '@azauto/shared';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Can } from '@/auth/Can';
import { usePermission } from '@/auth/usePermission';
import { Badge, Banner, Button, ErrorState, Spinner, toast } from '@/ui';
import { formatRate, formatSum, formatUsd } from '../money';
import {
  IconBox,
  IconCard,
  IconCash,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconLink,
  IconTrash,
  IconUsers,
} from '../icons';
import { useDeliverOrder, useOrder, useVoidPayment } from '../queries';
import type { Order } from '../types';
import {
  orderErrorMessage,
  paymentName,
  STATUS_TONE,
  statusView,
  useFirms,
  useOrderDate,
} from './format';
import { AddPaymentDialog, CancelDialog } from './OrderDialogs';
import { PaymentLinkDialog } from './PaymentLinkDialog';
import { Sheet } from './Sheet';
import { useStageFlow } from './StageFlow';

export type OrderDrawerProps = {
  /** `null` — yopiq. */
  orderId: string | null;
  onClose: () => void;
  onOpenClient: (clientId: string) => void;
};

function Block({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="or-dblock">
      <h4 className="or-dblock__title">
        {icon}
        {title}
      </h4>
      {children}
    </section>
  );
}

/** Buyurtma oynasi (manba 04, 2.3; tz/06 4.8.8) — o'ngdagi panel, `GET /orders/:id`. */
export function OrderDrawer({ orderId, onClose, onOpenClient }: OrderDrawerProps) {
  const { t } = useTranslation('orders');
  const id = useId();
  const q = useOrder(orderId);
  return (
    <Sheet
      open={!!orderId}
      onClose={onClose}
      variant="drawer"
      labelledBy={`${id}-title`}
      describedBy={`${id}-sub`}
      className="or-drawer"
    >
      {q.data ? (
        <DrawerContent
          order={q.data}
          titleId={`${id}-title`}
          subId={`${id}-sub`}
          onClose={onClose}
          onOpenClient={onOpenClient}
        />
      ) : (
        <>
          <header className="or-sheet__head">
            <h2 id={`${id}-title`}>{t('drawer.loadingTitle')}</h2>
            <button
              type="button"
              className="ui-icon-button or-sheet__close"
              aria-label={t('drawer.close')}
              onClick={onClose}
            >
              <IconClose />
            </button>
          </header>
          <div className="or-sheet__body" id={`${id}-sub`}>
            {q.isError ? (
              <ErrorState
                message={orderErrorMessage(q.error)}
                requestId={q.error.requestId}
                onRetry={() => void q.refetch()}
              />
            ) : (
              <Spinner label={t('common:loading')} />
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}

type Overlay = 'none' | 'link' | 'cancel' | 'payment';

function DrawerContent({
  order: o,
  titleId,
  subId,
  onClose,
  onOpenClient,
}: {
  order: Order;
  titleId: string;
  subId: string;
  onClose: () => void;
  onOpenClient: (clientId: string) => void;
}) {
  const { t } = useTranslation('orders');
  const date = useOrderDate();
  const firms = useFirms();
  const [overlay, setOverlay] = useState<Overlay>('none');
  const deliver = useDeliverOrder();
  const stage = useStageFlow();
  const voidPayment = useVoidPayment();
  const canVoid = usePermission('orders.deliver');
  const view = statusView(o.status);
  const delivered = o.status === 'DELIVERED';
  const cancelled = o.status === 'CANCELLED';
  const wholesale = o.segment === 'WHOLESALE';
  const rest = o.totals.debtUzs ?? o.totals.discountUzs ?? '0.00';
  const visiblePayments = o.payments.filter((p) => p.status !== 'VOIDED');
  const online = o.invoices;
  // To'lanmagan qism; to'liq to'langan bo'lsa hisob standart summasi — butun summa (4.7.3).
  const linkSum =
    o.totals.unpaidUzs.startsWith('-') || o.totals.unpaidUzs === '0.00'
      ? o.totals.totalUzs
      : o.totals.unpaidUzs;
  const stageIdx = o.wholesaleStage ? WHOLESALE_STAGES.indexOf(o.wholesaleStage) : -1;
  const nextStage = stageIdx >= 0 ? WHOLESALE_STAGES[stageIdx + 1] : undefined;
  const prevStage = stageIdx > 0 ? WHOLESALE_STAGES[stageIdx - 1] : undefined;

  const sub = [
    date(o.createdAt),
    o.externalNumber ? t('drawer.sub1c', { n: o.externalNumber }) : null,
    o.warehouse ? t('drawer.subWarehouse', { name: o.warehouse.name }) : null,
    t('drawer.subRate', { rate: formatRate(o.rate) }),
  ]
    .filter(Boolean)
    .join(' · ');

  const showError = (e: unknown) => {
    toast.error(orderErrorMessage(e));
  };

  const onDeliver = () =>
    deliver.mutate(o, {
      onSuccess: () => {
        toast.success(t('drawer.markedDelivered'));
        onClose();
      },
      onError: showError,
    });

  return (
    <>
      <header className="or-sheet__head">
        <div className="or-sheet__heading">
          <div className="or-drawer__titlebar">
            <h2 id={titleId}>{t('drawer.title', { id: o.label })}</h2>
            <span className="or-status">
              <Badge tone={STATUS_TONE[view]}>{t(`status.${view}`)}</Badge>
            </span>
          </div>
          <p id={subId} className="or-sheet__desc">
            {sub}
          </p>
        </div>
        <button
          type="button"
          className="ui-icon-button or-sheet__close"
          aria-label={t('drawer.close')}
          onClick={onClose}
        >
          <IconClose />
        </button>
      </header>

      <div className="or-sheet__body">
        {cancelled ? (
          <div className="or-drawer__banner">
            <Banner tone="danger">
              {t('drawer.cancelled', { reason: o.cancelReason ?? '—' })}
            </Banner>
          </div>
        ) : (
          <ol className="or-steps" aria-label={t('drawer.steps')}>
            <li data-done="true">
              <i>
                <IconCheck />
              </i>
              {t('drawer.stepCreated')}
            </li>
            <li className="or-steps__line" data-done={delivered || undefined} aria-hidden="true" />
            <li data-done={delivered || undefined}>
              <i>{delivered ? <IconCheck /> : '2'}</i>
              {t('drawer.stepDelivered')}
            </li>
          </ol>
        )}

        {wholesale && o.wholesaleStage && (
          <Block icon={<IconBox />} title={t('stage.title')}>
            <p>
              <Badge tone="info">{t(`stage.${o.wholesaleStage}`)}</Badge>{' '}
              {o.wholesaleStageChangedAt && (
                <span className="or-muted">{date(o.wholesaleStageChangedAt)}</span>
              )}
            </p>
            {o.can.moveStage && (
              <div className="or-dblock__action">
                {prevStage && (
                  <Button
                    size="sm"
                    disabled={stage.pending}
                    aria-label={t('stage.backLabel', { stage: t(`stage.${prevStage}`) })}
                    onClick={() => stage.start(o, 'BACK')}
                  >
                    <IconChevronLeft />
                  </Button>
                )}
                {nextStage && (
                  <Button
                    size="sm"
                    loading={stage.pending}
                    onClick={() => stage.start(o, 'FORWARD')}
                  >
                    {t(`stage.${nextStage}`)}
                    <IconChevronRight />
                  </Button>
                )}
              </div>
            )}
          </Block>
        )}

        <Block icon={<IconUsers />} title={t('drawer.client')}>
          <dl className="or-dgrid">
            <div>
              <dt>{t('drawer.client')}</dt>
              <dd>
                <button type="button" className="or-link" onClick={() => onOpenClient(o.client.id)}>
                  {o.client.name}
                </button>
              </dd>
            </div>
            <div>
              <dt>{t('drawer.phone')}</dt>
              <dd>{o.client.phone ?? '—'}</dd>
            </div>
            <div>
              <dt>{t('drawer.vehicle')}</dt>
              <dd>
                {o.vehicle ? [o.vehicle.model, o.vehicle.year].filter(Boolean).join(' ') : '—'}
              </dd>
            </div>
            <div>
              <dt>{t('drawer.seller')}</dt>
              <dd>{o.seller?.name ?? t('list.shop')}</dd>
            </div>
            {o.note && (
              <div className="or-dgrid__full">
                <dt>{t('drawer.note')}</dt>
                <dd>{o.note}</dd>
              </div>
            )}
          </dl>
        </Block>

        <Block icon={<IconBox />} title={t('drawer.items')}>
          {o.items.length === 0 ? (
            <p className="or-muted">{t('drawer.noItems')}</p>
          ) : (
            <table className="or-mini">
              <thead>
                <tr>
                  <th scope="col">{t('drawer.itemName')}</th>
                  <th scope="col" className="or-num">
                    {t('drawer.itemQty')}
                  </th>
                  <th scope="col" className="or-num">
                    {t('drawer.itemSum')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {o.items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      {i.name}
                      <small>
                        {[i.brandName, i.catalogNumber ?? i.productCode]
                          .filter(Boolean)
                          .join(' · ')}{' '}
                        · {t('drawer.priceEach', { sum: formatSum(i.unitPriceUzs) })}
                      </small>
                    </td>
                    <td className="or-num">{t('drawer.qtyValue', { count: i.quantity })}</td>
                    <td className="or-num">
                      <b>{formatSum(i.lineTotalUzs)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Block>

        <Block icon={<IconCash />} title={t('drawer.payment')}>
          <div className="or-summary">
            <div className="or-summary__row" data-total="true">
              <span>{t('drawer.total')}</span>
              <b>
                {t('drawer.som', { sum: formatSum(o.totals.totalUzs) })} ·{' '}
                {formatUsd(o.totals.totalUsd)}
              </b>
            </div>
            {visiblePayments.map((p) => (
              <div key={p.id} className="or-summary__row">
                <span>
                  {p.source === 'SETTLEMENT'
                    ? t('drawer.settlement')
                    : p.source === 'ONLINE'
                      ? t('drawer.onlineLine', { name: p.methodName })
                      : paymentName(p, firms)}
                </span>
                <b>
                  {p.currency === 'USD'
                    ? t('drawer.usdSom', {
                        usd: formatUsd(p.amount),
                        sum: formatSum(p.amountUzs),
                      })
                    : t('drawer.som', { sum: formatSum(p.amountUzs) })}
                  {wholesale &&
                    canVoid &&
                    p.source === 'MANUAL' &&
                    p.status === 'ACCEPTED' &&
                    o.wholesaleStage !== 'PAID' && (
                      <button
                        type="button"
                        className="ui-icon-button"
                        aria-label={t('drawer.voidPayment', { name: p.methodName })}
                        disabled={voidPayment.isPending}
                        onClick={() =>
                          voidPayment.mutate(
                            { order: o, paymentId: p.id },
                            {
                              onSuccess: () => toast.success(t('drawer.voided')),
                              onError: showError,
                            },
                          )
                        }
                      >
                        <IconTrash />
                      </button>
                    )}
                </b>
              </div>
            ))}
            {rest !== '0.00' && (
              <div className="or-summary__row" data-muted="true">
                <span>{t(o.totals.debtUzs !== undefined ? 'drawer.debt' : 'drawer.discount')}</span>
                <b>{t('drawer.som', { sum: formatSum(rest) })}</b>
              </div>
            )}
          </div>
          {wholesale &&
            !cancelled &&
            o.wholesaleStage !== 'PAID' &&
            o.totals.debtUzs !== undefined &&
            o.totals.debtUzs !== '0.00' && (
              <Can permission="orders.wholesalePayments">
                <div className="or-dblock__action">
                  <Button size="sm" onClick={() => setOverlay('payment')}>
                    <IconCash />
                    {t('drawer.addPayment')}
                  </Button>
                </div>
              </Can>
            )}
        </Block>

        <Block icon={<IconCard />} title={t('drawer.online')}>
          {online.length > 0 ? (
            online.map((v) => (
              <div key={v.id} className="or-online-row">
                <span
                  className="or-dot"
                  data-tone={
                    v.status === 'PAID' ? 'success' : v.status === 'CANCELLED' ? 'danger' : 'info'
                  }
                  aria-hidden="true"
                />
                <span className="or-online-row__text">
                  {v.provider} · {t(`invoice.${v.status}`)}
                  <small>{date(v.paidAt ?? v.createdAt)}</small>
                </span>
                <b>{t('drawer.som', { sum: formatSum(v.amountUzs) })}</b>
              </div>
            ))
          ) : (
            <p className="or-muted">{t('drawer.onlineNone')}</p>
          )}
          {o.can.createInvoice && (
            <div className="or-dblock__action">
              <Button size="sm" onClick={() => setOverlay('link')}>
                <IconLink />
                {t('drawer.paymentLink', { sum: formatSum(linkSum) })}
              </Button>
            </div>
          )}
        </Block>
      </div>

      <footer className="or-sheet__foot" data-toast-avoid="">
        <Button onClick={onClose}>{t('drawer.close')}</Button>
        <span className="or-grow" />
        {o.can.cancel && (
          <Button variant="danger-soft" onClick={() => setOverlay('cancel')}>
            {t('drawer.cancel')}
          </Button>
        )}
        {o.can.deliver && (
          <Button variant="primary" loading={deliver.isPending} onClick={onDeliver}>
            <IconCheck />
            {t('drawer.markDelivered')}
          </Button>
        )}
      </footer>

      <PaymentLinkDialog
        open={overlay === 'link'}
        order={o}
        defaultSum={linkSum}
        onClose={() => setOverlay('none')}
      />
      <CancelDialog open={overlay === 'cancel'} order={o} onClose={() => setOverlay('none')} />
      {stage.element}
      <AddPaymentDialog open={overlay === 'payment'} order={o} onClose={() => setOverlay('none')} />
    </>
  );
}
