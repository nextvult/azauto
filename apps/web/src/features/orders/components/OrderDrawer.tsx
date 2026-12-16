import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Banner, Button, toast } from '@/ui';
import {
  formatSum,
  formatUsdShort,
  orderPaid,
  orderRemainder,
  orderTotal,
  paymentLinkDefault,
} from '../calc';
import {
  IconBox,
  IconCard,
  IconCash,
  IconCheck,
  IconClose,
  IconLink,
  IconTruck,
  IconUsers,
} from '../icons';
import { useOrderMutations } from '../queries';
import type { Order, OrderDelivery } from '../types';
import { paymentLabel, STATUS_TONE, useOrderDate } from './format';
import { Sheet } from './Sheet';

export type OrderDrawerProps = {
  /** `null` — yopiq. */
  order: Order | null;
  rate: number;
  onClose: () => void;
  onOpenClient: (o: Order) => void;
  onPaymentLink: () => void;
  onCourier: () => void;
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

/** Buyurtma tafsiloti — o'ngdagi panel (maket `#drawer-buyurtma`, 620 px). */
export function OrderDrawer({
  order,
  rate,
  onClose,
  onOpenClient,
  onPaymentLink,
  onCourier,
}: OrderDrawerProps) {
  const { t } = useTranslation('orders');
  const id = useId();
  const { update } = useOrderMutations();
  return (
    <Sheet
      open={!!order}
      onClose={onClose}
      variant="drawer"
      labelledBy={`${id}-title`}
      describedBy={`${id}-sub`}
      className="or-drawer"
    >
      {order && (
        <DrawerContent
          order={order}
          rate={rate}
          titleId={`${id}-title`}
          subId={`${id}-sub`}
          onClose={onClose}
          onOpenClient={onOpenClient}
          onPaymentLink={onPaymentLink}
          onCourier={onCourier}
          onDelivered={() => {
            update(order.id, (o) => ({
              ...o,
              status: 'delivered',
              delivery:
                o.delivery.state === 'pickup' ? { ...o.delivery, state: 'pickedUp' } : o.delivery,
            }));
            onClose();
            toast.success(t('drawer.markedDelivered'));
          }}
        />
      )}
    </Sheet>
  );
}

function DrawerContent({
  order: o,
  rate,
  titleId,
  subId,
  onClose,
  onOpenClient,
  onPaymentLink,
  onCourier,
  onDelivered,
}: Omit<OrderDrawerProps, 'order'> & {
  order: Order;
  titleId: string;
  subId: string;
  onDelivered: () => void;
}) {
  const { t } = useTranslation('orders');
  const date = useOrderDate();
  const total = orderTotal(o);
  const rest = orderRemainder(o);
  const delivered = o.status === 'delivered';
  const online = o.payments.filter((p) => p.online);
  const sub = [
    date(o.createdAt, 'long'),
    o.ext1c ? t('drawer.sub1c', { n: o.ext1c }) : null,
    t('drawer.subWarehouse', { name: o.warehouse }),
    t('drawer.subRate', { rate: formatSum(rate) }),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <header className="or-sheet__head">
        <div className="or-sheet__heading">
          <div className="or-drawer__titlebar">
            <h2 id={titleId}>{t('drawer.title', { id: o.id })}</h2>
            <span className="or-status">
              <Badge tone={STATUS_TONE[o.status]}>{t(`status.${o.status}`)}</Badge>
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
        {o.status === 'notSent' && (
          <div className="or-drawer__banner">
            <Banner tone="warning">{t('drawer.notSent')}</Banner>
          </div>
        )}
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

        <Block icon={<IconUsers />} title={t('drawer.client')}>
          <dl className="or-dgrid">
            <div>
              <dt>{t('drawer.client')}</dt>
              <dd>
                <button type="button" className="or-link" onClick={() => onOpenClient(o)}>
                  {o.client.name}
                </button>
              </dd>
            </div>
            <div>
              <dt>{t('drawer.phone')}</dt>
              <dd>{o.client.phone}</dd>
            </div>
            <div>
              <dt>{t('drawer.vehicle')}</dt>
              <dd>{o.vehicle || '—'}</dd>
            </div>
            <div>
              <dt>{t('drawer.seller')}</dt>
              <dd>{o.seller}</dd>
            </div>
          </dl>
        </Block>

        <Block icon={<IconBox />} title={t('drawer.items')}>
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
              {o.items.map((i, n) => (
                <tr key={n}>
                  <td>
                    {i.name}
                    <small>{t('drawer.priceEach', { sum: formatSum(i.price) })}</small>
                  </td>
                  <td className="or-num">{t('drawer.qtyValue', { count: i.qty })}</td>
                  <td className="or-num">
                    <b>{formatSum(i.qty * i.price)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>

        <Block icon={<IconCash />} title={t('drawer.payment')}>
          <div className="or-summary">
            <div className="or-summary__row" data-total="true">
              <span>{t('drawer.total')}</span>
              <b>
                {t('drawer.som', { sum: formatSum(total) })} · {formatUsdShort(total, rate)}
              </b>
            </div>
            {o.payments.map((p, n) => (
              <div key={n} className="or-summary__row">
                <span>{paymentLabel(t, p, true)}</span>
                <b>
                  {p.kind === 'usd'
                    ? t('drawer.usdSom', {
                        usd: formatUsdShort(p.amount, rate),
                        sum: formatSum(p.amount),
                      })
                    : t('drawer.som', { sum: formatSum(p.amount) })}
                </b>
              </div>
            ))}
            {rest > 0 && (
              <div className="or-summary__row" data-muted="true">
                <span>{t(o.mode === 'wholesale' ? 'drawer.debt' : 'drawer.discount')}</span>
                <b>{t('drawer.som', { sum: formatSum(rest) })}</b>
              </div>
            )}
          </div>
        </Block>

        <Block icon={<IconCard />} title={t('drawer.online')}>
          {online.length > 0 ? (
            online.map((p, n) => (
              <div key={n} className="or-online-row">
                <span className="or-dot" data-tone="success" aria-hidden="true" />
                <span className="or-online-row__text">
                  {paymentLabel(t, p)}
                  <small>{t('drawer.onlinePaid', { date: date(o.createdAt) })}</small>
                </span>
                <b>{t('drawer.som', { sum: formatSum(p.amount) })}</b>
              </div>
            ))
          ) : (
            <p className="or-muted">{t('drawer.onlineNone')}</p>
          )}
          <div className="or-dblock__action">
            {/* Standart summa — to'lanmagan qism; to'liq to'langanda havola kerak emas (F-02). */}
            {paymentLinkDefault(o) > 0 ? (
              <Button size="sm" onClick={onPaymentLink}>
                <IconLink />
                {t('drawer.paymentLink', { sum: formatSum(paymentLinkDefault(o)) })}
              </Button>
            ) : (
              <>
                <Button size="sm" disabled aria-describedby={`${subId}-paid`}>
                  <IconLink />
                  {t('drawer.paymentLinkNone')}
                </Button>
                <small id={`${subId}-paid`} className="or-muted">
                  {t('drawer.paymentLinkPaid')}
                </small>
              </>
            )}
          </div>
        </Block>

        <Block icon={<IconTruck />} title={t('drawer.delivery')}>
          <DeliveryInfo
            d={o.delivery}
            collect={!delivered && rest === 0 && orderPaid(o) < total ? total - orderPaid(o) : 0}
          />
          {/* Berilgan buyurtmani yana kuryerga berib bo'lmaydi — holat qarama-qarshi bo'lardi (F-12). */}
          {!delivered && (
            <div className="or-dblock__action">
              <Button size="sm" onClick={onCourier}>
                <IconTruck />
                {t('drawer.toCourier')}
              </Button>
            </div>
          )}
        </Block>
      </div>

      <footer className="or-sheet__foot">
        <Button onClick={onClose}>{t('drawer.close')}</Button>
        <span className="or-grow" />
        {!delivered && (
          <Button variant="primary" onClick={onDelivered}>
            <IconCheck />
            {t('drawer.markDelivered')}
          </Button>
        )}
      </footer>
    </>
  );
}

function DeliveryInfo({ d, collect }: { d: OrderDelivery; collect: number }) {
  const { t } = useTranslation('orders');
  if (d.state === 'pickup' || d.state === 'pickedUp' || d.state === 'none' || !d.courier) {
    const key =
      d.state === 'pickup'
        ? 'drawer.noDeliveryPickup'
        : d.state === 'pickedUp'
          ? 'drawer.noDeliveryPickedUp'
          : 'drawer.noDelivery';
    return <p className="or-muted">{t(key)}</p>;
  }
  const tone = d.state === 'onRoad' ? 'info' : d.state === 'returned' ? 'danger' : 'success';
  const toCollect = d.collect ?? collect;
  return (
    <dl className="or-dgrid or-dgrid--card">
      <div>
        <dt>{t('drawer.courier')}</dt>
        <dd>{d.courier}</dd>
      </div>
      <div>
        <dt>{t('drawer.deliveryState')}</dt>
        <dd>
          <Badge tone={tone}>{t(`deliveryState.${d.state}`)}</Badge>
        </dd>
      </div>
      <div>
        <dt>{t('drawer.zone')}</dt>
        <dd>{d.zone}</dd>
      </div>
      <div>
        <dt>{t('drawer.collect')}</dt>
        <dd>
          {toCollect > 0 ? t('drawer.som', { sum: formatSum(toCollect) }) : t('drawer.noCollect')}
        </dd>
      </div>
      {d.returnReason && (
        <div className="or-dgrid__full">
          <dt>{t('drawer.returnReason')}</dt>
          <dd>{d.returnReason}</dd>
        </div>
      )}
    </dl>
  );
}
