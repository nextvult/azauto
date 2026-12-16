import { Fragment, useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { usePermission } from '@/auth/usePermission';
import { Button, Select } from '@/ui';
import { inPeriod, money } from '../format';
import { DlIcon } from '../icons';
import type { Courier, Delivery, DeliveryStatus, Period } from '../types';
import { Avatar, Chips, PeriodSwitch, Section, Stat } from './shared';

type StatusFilter = 'all' | DeliveryStatus;

const STATUS_TONE: Record<DeliveryStatus, string> = {
  onWay: 'primary',
  delivered: 'success',
  returned: 'attention',
  cancelled: 'outline',
};

/** Yo'l chizig'i (Berildi → Yo'lda → Yakun): nuqta/chiziq holatlari. */
const STEPS: Record<DeliveryStatus, readonly string[]> = {
  onWay: ['on', 'on', 'on now', 'off', 'off'],
  delivered: ['ok', 'ok', 'ok', 'ok', 'ok'],
  returned: ['ok', 'ok', 'ok', 'err', 'err'],
  cancelled: ['ok', 'ok', 'ok'],
};

export type DeliveriesPanelProps = {
  /** Namuna «bugun»i (ISO) — davr filtri shunga nisbatan. */
  today: string;
  deliveries: readonly Delivery[];
  couriers: readonly Courier[];
  onAdd: () => void;
  onAcceptCash: (courier: Courier) => void;
};

export function DeliveriesPanel({
  today,
  deliveries,
  couriers,
  onAdd,
  onAcceptCash,
}: DeliveriesPanelProps) {
  const { t } = useTranslation('delivery');
  // Kuryer haqi (zona narxi) faqat adminga (manba). Zona narxlari Sozlamalarda — `settings.manage`.
  const canPrices = usePermission('settings.manage');
  const cols = canPrices ? 6 : 5;
  const [period, setPeriod] = useState<Period>('today');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [courierId, setCourierId] = useState('');

  const byId = useMemo(() => new Map(couriers.map((c) => [c.id, c])), [couriers]);
  // Ro'yxat va holat sanoqlari — tanlangan davr bo'yicha; yuqoridagi plitkalar va kuryerlar —
  // bugungi ish (kunlik nazorat).
  const ofPeriod = deliveries.filter((d) => inPeriod(d.date, period, today));
  const todays = deliveries.filter((d) => d.date === today);
  const scoped = courierId ? ofPeriod.filter((d) => d.courierId === courierId) : ofPeriod;
  const count = (s: DeliveryStatus) => scoped.filter((d) => d.status === s).length;
  const visible = status === 'all' ? scoped : scoped.filter((d) => d.status === status);
  const onWay = visible.filter((d) => d.status === 'onWay');
  const done = visible.filter((d) => d.status !== 'onWay');

  const all = (s: DeliveryStatus) => todays.filter((d) => d.status === s);
  const shortCash = all('delivered').filter(
    (d) => d.collect !== null && d.collected !== undefined && d.collected < d.collect,
  ).length;
  const returned = all('returned');
  const cashTotal = couriers.reduce((s, c) => s + c.cash, 0);
  const working = couriers.filter((c) => todays.some((d) => d.courierId === c.id)).length;

  // Qaytish sababi — namunada kalit (`noAnswer`), tarjima qilinadi; erkin matn o'zicha ko'rinadi.
  const reasonText = (r: string) => t(`reasons.${r}`, { defaultValue: r });

  const periodLabels = {
    today: t('filter.today'),
    week: t('filter.week'),
    month: t('filter.month'),
  };

  const row = (d: Delivery) => {
    const c = byId.get(d.courierId);
    const short = d.collect !== null && d.collected !== undefined && d.collected < d.collect;
    return (
      <tr key={d.id} data-status={d.status}>
        <td>
          <div className="dl-strong">{d.order}</div>
          <div className="dl-code">
            {d.code} · {d.time}
          </div>
        </td>
        <td>
          <span className="dl-client">{d.client}</span>
          <div className="dl-sub">{d.address}</div>
        </td>
        <td>
          <div className="dl-person">
            {c && <Avatar initials={c.initials} size="sm" />}
            {c?.short}
          </div>
          <div className="dl-zone-row">
            <span className="dl-zone">{t(`zone.${d.zone}`)}</span>
          </div>
        </td>
        <td className="dl-num">
          {d.collect === null ? (
            <span className="ui-badge">{t('paid')}</span>
          ) : (
            <>
              {money(d.collect)}
              {d.collected !== undefined && (
                <div className={short ? 'dl-sub dl-nowrap dl-short' : 'dl-sub dl-nowrap'}>
                  {t(short ? 'collectedShort' : 'collected', { sum: money(d.collected) })}
                </div>
              )}
            </>
          )}
        </td>
        {canPrices && (
          <td className={d.fee === 0 ? 'dl-num dl-muted' : 'dl-num'}>
            {money(d.fee)}
            {d.status === 'returned' && <div className="dl-sub dl-nowrap">{t('halfFee')}</div>}
          </td>
        )}
        <td>
          <div className="dl-state">
            <span className="ui-badge dl-dot" data-tone={STATUS_TONE[d.status]}>
              {t(`status.${d.status}`)}
            </span>
            <span className="dl-steps" role="img" aria-label={t('steps')} title={t('steps')}>
              {STEPS[d.status].map((s, i) => (
                <span key={i} data-kind={i % 2 === 0 ? 'dot' : 'line'} data-s={s} />
              ))}
            </span>
            {d.reason && <span className="dl-reason">{reasonText(d.reason)}</span>}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <>
      <div className="dl-grid4">
        <Stat
          icon="courier"
          label={t('stats.onWay')}
          value={all('onWay').length}
          unit={t('pcs')}
          sub={t('stats.onWayHint')}
        />
        <Stat
          icon="checkDouble"
          label={t('stats.delivered')}
          value={all('delivered').length}
          unit={t('pcs')}
          sub={
            shortCash > 0 ? (
              <span className="ui-badge" data-tone="warning">
                {t('stats.shortCash', { count: shortCash })}
              </span>
            ) : (
              t('stats.noShortCash')
            )
          }
        />
        <Stat
          icon="reply"
          label={t('stats.returned')}
          value={returned.length}
          unit={t('pcs')}
          sub={returned[0]?.reason ? reasonText(returned[0].reason) : t('stats.noReturns')}
        />
        <Stat
          icon="money"
          label={t('stats.cash')}
          value={money(cashTotal)}
          unit={t('som')}
          sub={t('stats.cashHint')}
        />
      </div>

      <div className="dl-filters">
        <span className="dl-filters__label">
          <DlIcon name="filter" />
          {t('filter.label')}
        </span>
        <div className="dl-fgroup">
          <span className="dl-fname">{t('filter.period')}</span>
          <PeriodSwitch
            value={period}
            onChange={setPeriod}
            label={t('filter.period')}
            labels={periodLabels}
          />
        </div>
        <span className="dl-sep" />
        <div className="dl-fgroup">
          <span className="dl-fname">{t('filter.status')}</span>
          <Chips
            label={t('filter.status')}
            value={status}
            onChange={setStatus}
            items={[
              { value: 'all', label: t('status.all'), count: scoped.length },
              { value: 'onWay', label: t('status.onWay'), count: count('onWay') },
              { value: 'delivered', label: t('status.delivered'), count: count('delivered') },
              { value: 'returned', label: t('status.returned'), count: count('returned') },
              { value: 'cancelled', label: t('status.cancelled'), count: count('cancelled') },
            ]}
          />
        </div>
        <span className="dl-sep" />
        <Select
          className="dl-courier-select"
          aria-label={t('filter.courier')}
          value={courierId}
          onChange={(e) => setCourierId(e.target.value)}
          placeholder={t('filter.allCouriers')}
          options={couriers.map((c) => ({ value: c.id, label: c.name }))}
        />
      </div>

      <div className="dl-help">
        <DlIcon name="info" />
        <span>
          <Trans t={t} i18nKey="help" components={{ b: <b /> }} />
        </span>
      </div>

      <div className="dl-two">
        <Section
          icon="courier"
          title={t('list.title')}
          count={visible.length}
          hint={t(`list.hint_${period}`)}
          actions={
            <Button variant="primary" onClick={onAdd}>
              <DlIcon name="plus" />
              {t('list.add')}
            </Button>
          }
          {...(canPrices
            ? { footer: <span className="dl-foot-note">{t('list.footer')}</span> }
            : {})}
        >
          <div className="dl-legend">
            <span className="dl-legend__name">
              <DlIcon name="info" />
              {t('legend.title')}
            </span>
            <span>
              <Trans t={t} i18nKey="legend.text" components={{ b: <b /> }} />
            </span>
            <div className="dl-legend__items">
              <span className="dl-legend__item" data-c="accent">
                {t('legend.active')}
              </span>
              <span className="dl-legend__item" data-c="attention">
                {t('legend.returned')}
              </span>
              <span className="dl-legend__item" data-c="strong">
                {t('legend.notYet')}
              </span>
            </div>
          </div>
          <div className="dl-table-wrap">
            <table className="dl-table dl-table--deliveries">
              <thead>
                <tr>
                  <th scope="col">{t('cols.order')}</th>
                  <th scope="col">{t('cols.client')}</th>
                  <th scope="col">{t('cols.courier')}</th>
                  <th scope="col" className="dl-num dl-tip" title={t('cols.collectTip')}>
                    {t('cols.collect')}
                  </th>
                  {canPrices && (
                    <th scope="col" className="dl-num dl-tip" title={t('cols.feeTip')}>
                      {t('cols.fee')}
                    </th>
                  )}
                  <th scope="col">{t('cols.status')}</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr className="dl-group-row">
                    <td colSpan={cols}>
                      <div className="dl-empty" role="status">
                        <span className="dl-empty__icon">
                          <DlIcon name="courier" />
                        </span>
                        <h3>{t('empty.title')}</h3>
                        <p>{t('empty.text')}</p>
                      </div>
                    </td>
                  </tr>
                )}
                {[
                  { key: 'onWay', icon: 'courier' as const, rows: onWay },
                  { key: 'done', icon: 'checkDouble' as const, rows: done },
                ].map((g) =>
                  g.rows.length === 0 ? null : (
                    <Fragment key={g.key}>
                      {status === 'all' && (
                        <tr className="dl-group-row">
                          <td colSpan={cols}>
                            <div className="dl-group">
                              <DlIcon name={g.icon} />
                              {t(`group.${g.key}`)}
                              <span className="ui-badge">{g.rows.length}</span>
                              <span className="dl-group__hint">{t(`group.${g.key}Hint`)}</span>
                            </div>
                          </td>
                        </tr>
                      )}
                      {g.rows.map(row)}
                    </Fragment>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          icon="staff"
          title={t('couriers.title')}
          badge={
            <span className="ui-badge dl-dot">{t('couriers.atWork', { count: working })}</span>
          }
          hint={t('couriers.hint')}
          footer={<span className="dl-foot-note">{t('couriers.footer')}</span>}
          className="dl-couriers-section"
        >
          <CourierList couriers={couriers} deliveries={todays} onAcceptCash={onAcceptCash} />
        </Section>
      </div>
    </>
  );
}

function CourierList({
  couriers,
  deliveries,
  onAcceptCash,
}: {
  couriers: readonly Courier[];
  deliveries: readonly Delivery[];
  onAcceptCash: (c: Courier) => void;
}) {
  const { t } = useTranslation('delivery');
  const canPrices = usePermission('settings.manage');
  // Umumiy «Oylik va davomat» faqat hammaning oyligini ko'radiganga havola; boshqalarga u
  // «Mening oyligim» bo'lib ochilardi — ism oddiy matn (F-17).
  const canPayroll = usePermission('payroll.readAll');
  return (
    <div className="dl-couriers">
      {couriers.map((c) => {
        const mine = deliveries.filter((d) => d.courierId === c.id);
        const onWay = mine.filter((d) => d.status === 'onWay').length;
        const delivered = mine.filter((d) => d.status === 'delivered').length;
        const fee = mine
          .filter((d) => d.status === 'delivered' || d.status === 'returned')
          .reduce((s, d) => s + d.fee, 0);
        return (
          <div className="dl-courier" key={c.id}>
            <div className="dl-courier__head">
              <Avatar initials={c.initials} size="lg" presence={c.presence} />
              <div className="dl-grow">
                {canPayroll ? (
                  <Link
                    className="dl-courier__name"
                    to="/payroll"
                    title={t('couriers.payrollLink')}
                  >
                    {c.name}
                  </Link>
                ) : (
                  <span className="dl-courier__name">{c.name}</span>
                )}
                <div className="dl-courier__sub">
                  {t('couriers.arrived', { time: c.arrivedAt })}
                </div>
              </div>
            </div>
            <div className="dl-courier__nums">
              <div>
                <b>{onWay}</b>
                <span>{t('couriers.onWay')}</span>
              </div>
              <div>
                <b>{delivered}</b>
                <span>{t('couriers.delivered')}</span>
              </div>
              {canPrices && (
                <div>
                  <b>{money(fee)}</b>
                  <span>{t('couriers.fee')}</span>
                </div>
              )}
            </div>
            <div className="dl-cash">
              <div>
                <div className="dl-cash__label">
                  {t(c.cashFromYesterday ? 'couriers.cashYesterday' : 'couriers.cash')}
                </div>
                <div className={c.cashFromYesterday ? 'dl-cash__sum dl-debt' : 'dl-cash__sum'}>
                  {t('sum', { sum: money(c.cash) })}
                </div>
              </div>
              <Button
                size="sm"
                onClick={() => onAcceptCash(c)}
                aria-label={`${t('couriers.accept')}: ${c.name}`}
              >
                <DlIcon name="money" />
                {t('couriers.accept')}
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
