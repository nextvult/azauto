import { Trans, useTranslation } from 'react-i18next';
import { Button } from '@/ui';
import {
  formatSum,
  formatUsd,
  parseAmount,
  parseUsdCents,
  PAYMENT_FIELDS,
  usdToSom,
} from '../calc';
import type { Draft, DraftTotals, OrderStep } from '../draft';
import { IconCheck, IconInfo, IconWarning } from '../icons';
import type { OrderMode, Product } from '../types';

const VERDICT = {
  empty: { icon: IconInfo, key: 'new.saveBlockedEmpty' },
  over: { icon: IconWarning, key: 'new.state.over' },
  zero: { icon: IconWarning, key: 'new.state.zero' },
  full: { icon: IconCheck, key: 'new.state.full' },
  debt: { icon: IconWarning, key: 'new.state.debt' },
  discount: { icon: IconInfo, key: 'new.state.discount' },
} as const;

function Verdict({ mode, totals }: { mode: OrderMode; totals: DraftTotals }) {
  const { t } = useTranslation('orders');
  const v = VERDICT[totals.state];
  const Icon = v.icon;
  const key = totals.state === 'over' && mode === 'wholesale' ? 'new.state.overWholesale' : v.key;
  return (
    <div className="no-verdict" data-state={totals.state} role="status">
      <Icon />
      <span>
        <Trans
          t={t}
          i18nKey={key}
          values={{ sum: formatSum(totals.diff), paid: formatSum(totals.paid) }}
          components={{ b: <b /> }}
        />
      </span>
    </div>
  );
}

/** O'ng ustun — har bosqichda doimiy qisqa «Jami» xulosasi (maket `.nb-ong` hisob kartasi). */
export function OrderSummary({
  mode,
  draft,
  totals,
  rate,
  priceType,
  showPayment,
}: {
  mode: OrderMode;
  draft: Draft;
  totals: DraftTotals;
  rate: number;
  priceType: string;
  /** To'lov bosqichidan boshlab — to'langan summa va holat. */
  showPayment: boolean;
}) {
  const { t } = useTranslation('orders');
  const wholesale = mode === 'wholesale';
  return (
    <aside className="no-aside" aria-label={t('new.summary')}>
      <div className="no-block__head no-aside__head">
        <h3 className="no-block__name">{t('new.summary')}</h3>
      </div>
      <div className="no-calc">
        <div className="no-calc__row">
          <span>{t('new.sumClient')}</span>
          <span>{draft.client?.name ?? '—'}</span>
        </div>
        <div className="no-calc__row">
          <span>{t('new.sumItems')}</span>
          <span className="no-num-font">
            {t('new.sumItemsValue', { kinds: totals.kinds, count: totals.pieces })}
          </span>
        </div>
        {wholesale && (
          <div className="no-calc__row">
            <span>{t('new.sumPriceType')}</span>
            <span>{priceType}</span>
          </div>
        )}
        <div className="no-calc__row">
          <span>{t('new.sumRate')}</span>
          <span className="no-num-font">{t('new.rateValue', { rate: formatSum(rate) })}</span>
        </div>
        <div className="no-calc__total">
          <span>{t('new.total')}</span>
          <div className="no-calc__value" aria-live="polite">
            <b>
              {formatSum(totals.total)} <small>{t('new.som')}</small>
            </b>
            <span>{t('new.approxUsd', { usd: formatUsd(totals.total, rate) })}</span>
          </div>
        </div>
      </div>
      {showPayment && (
        <>
          <div className="no-lines">
            <div className="no-lines__row">
              <span>{t('new.paid')}</span>
              <span className="no-num-font">
                {t('drawer.som', { sum: formatSum(totals.paid) })}
              </span>
            </div>
            <div className="no-lines__row" data-danger={wholesale || undefined}>
              <span>{t(wholesale ? 'new.debtDiff' : 'new.discountDiff')}</span>
              <span className="no-num-font">
                {t('drawer.som', { sum: formatSum(Math.max(0, totals.total - totals.paid)) })}
              </span>
            </div>
          </div>
          <Verdict mode={mode} totals={totals} />
        </>
      )}
    </aside>
  );
}

function ReviewHead({
  title,
  step,
  onEdit,
}: {
  title: string;
  step: OrderStep;
  onEdit: (step: OrderStep) => void;
}) {
  const { t } = useTranslation('orders');
  return (
    <div className="no-block__head">
      <h3 className="no-block__name">
        <span className="no-step">{step}</span>
        {title}
      </h3>
      <Button size="sm" variant="ghost" className="no-review__edit" onClick={() => onEdit(step)}>
        {t('new.review.edit')}
      </Button>
    </div>
  );
}

/** 5-bosqich «Tasdiq»: kiritilganlarning hammasi bir joyda; har bo'lim yonida «O'zgartirish». */
export function OrderReview({
  mode,
  draft: d,
  vehicle,
  byId,
  totals,
  rate,
  onEdit,
}: {
  mode: OrderMode;
  draft: Draft;
  vehicle: { model: string; year: number | null } | null;
  byId: ReadonlyMap<string, Product>;
  totals: DraftTotals;
  rate: number;
  onEdit: (step: OrderStep) => void;
}) {
  const { t } = useTranslation('orders');
  const pays = PAYMENT_FIELDS.flatMap((f) => {
    const v = f === 'cash' ? totals.cashShown : d.pay[f];
    const n = f === 'usd' ? parseUsdCents(v) : parseAmount(v);
    if (!n) return [];
    const text =
      f === 'usd'
        ? `${(n / 100).toFixed(2).replace(/\.00$/, '')} $ = ${formatSum(usdToSom(n, rate))} ${t('new.som')}`
        : `${formatSum(n)} ${t('new.som')}`;
    return [{ f, text: f === 'firm' && d.firmName ? `${text} · ${d.firmName}` : text }];
  });
  return (
    <div className="no-review">
      <div className="no-review__intro">
        <h3>{t('new.review.title')}</h3>
        <p className="no-hint">{t('new.review.hint')}</p>
      </div>
      <section className="no-block">
        <ReviewHead onEdit={onEdit} title={t('new.steps.1')} step={1} />
        <dl className="no-review__dl">
          <dt>{t('new.review.client')}</dt>
          <dd>
            {d.client?.name}
            {d.client?.phone && <span className="no-faint"> · {d.client.phone}</span>}
          </dd>
          {mode === 'retail' && (
            <>
              <dt>{t('new.vehicles')}</dt>
              <dd>{vehicle ? [vehicle.model, vehicle.year].filter(Boolean).join(' ') : '—'}</dd>
            </>
          )}
        </dl>
      </section>
      <section className="no-block">
        <ReviewHead onEdit={onEdit} title={t('new.steps.3')} step={3} />
        <ul className="no-review__items">
          {d.cart.map((l) => {
            const p = byId.get(l.id);
            if (!p) return null;
            return (
              <li key={l.id}>
                <span className="no-grow">
                  {p.name}{' '}
                  <span className="no-faint">
                    · {p.brand} · {p.code}
                  </span>
                </span>
                <span className="no-num-font no-faint">
                  {l.qty} × {formatSum(p.price)}
                </span>
                <b className="no-num-font">{formatSum(p.price * l.qty)}</b>
              </li>
            );
          })}
        </ul>
        <dl className="no-review__dl">
          <dt>{t('new.warehouse')}</dt>
          <dd>{d.warehouse}</dd>
          <dt>{t('new.comment')}</dt>
          <dd>{d.comment.trim() || '—'}</dd>
        </dl>
      </section>
      <section className="no-block">
        <ReviewHead onEdit={onEdit} title={t('new.steps.4')} step={4} />
        <dl className="no-review__dl">
          {pays.length ? (
            pays.map((p) => (
              <div key={p.f} className="no-review__pair">
                <dt>{t(`new.pay.${p.f}`)}</dt>
                <dd className="no-num-font">{p.text}</dd>
              </div>
            ))
          ) : (
            <div className="no-review__pair">
              <dt>{t('new.payTypes')}</dt>
              <dd>—</dd>
            </div>
          )}
        </dl>
        <Verdict mode={mode} totals={totals} />
      </section>
    </div>
  );
}
