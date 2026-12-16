import { useId, type ComponentType } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Badge, Button } from '@/ui';
import {
  formatSum,
  formatUsd,
  parseAmount,
  parseUsdCents,
  PAYMENT_FIELDS,
  usdToSom,
  type PaymentField,
} from '../calc';
import type { Draft, DraftTotals } from '../draft';
import {
  IconBolt,
  IconCard,
  IconCash,
  IconCheck,
  IconInfo,
  IconLink,
  IconPencil,
  IconSend,
  IconShop,
  IconWallet,
  IconWarning,
} from '../icons';
import type { OrderMode } from '../types';
import '../payment.css';

const FIELD_ICON: Record<PaymentField, ComponentType> = {
  usd: IconCash,
  cash: IconCash,
  card: IconCard,
  click: IconWallet,
  transfer: IconSend,
  firm: IconShop,
};

export type PaymentPanelProps = {
  mode: OrderMode;
  draft: Draft;
  totals: DraftTotals;
  rate: number;
  firms: string[];
  priceType: string;
  firmError?: string | undefined;
  onPay: (field: PaymentField, value: string) => void;
  onCashBlur: () => void;
  onFirmName: (v: string) => void;
};

/** 4-bosqich: hisob, aralash to'lov, jonli xulosa (maket `.nb-ong`). */
export function PaymentPanel({
  mode,
  draft,
  totals,
  rate,
  firms,
  priceType,
  firmError,
  onPay,
  onCashBlur,
  onFirmName,
}: PaymentPanelProps) {
  const { t } = useTranslation('orders');
  const id = useId();
  const wholesale = mode === 'wholesale';
  const usdSom = usdToSom(parseUsdCents(draft.pay.usd), rate);
  const firmOn = parseAmount(draft.pay.firm) > 0;
  const { state, diff, paid, total } = totals;

  const summary = {
    empty: { icon: IconInfo, key: 'new.saveBlockedEmpty' },
    over: { icon: IconWarning, key: wholesale ? 'new.state.overWholesale' : 'new.state.over' },
    zero: { icon: IconWarning, key: 'new.state.zero' },
    full: { icon: IconCheck, key: 'new.state.full' },
    debt: { icon: IconWarning, key: 'new.state.debt' },
    discount: { icon: IconInfo, key: 'new.state.discount' },
  }[state];
  const SummaryIcon = summary.icon;

  return (
    <aside className="no-aside" aria-label={t('new.step5')}>
      <div className="no-block__head no-aside__head">
        <h3 className="no-block__name">
          <span className="no-step">4</span>
          {t('new.step5')}
        </h3>
      </div>

      <div className="no-calc">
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
              {formatSum(total)} <small>{t('new.som')}</small>
            </b>
            <span>{t('new.approxUsd', { usd: formatUsd(total, rate) })}</span>
          </div>
        </div>
      </div>

      <div className="no-pay-title">
        {t('new.payTypes')}
        <span>{t(wholesale ? 'new.payTypesHintWholesale' : 'new.payTypesHint')}</span>
      </div>
      <div className="no-pay">
        {PAYMENT_FIELDS.map((f) => {
          const Icon = FIELD_ICON[f];
          const value = f === 'cash' ? totals.cashShown : draft.pay[f];
          const filled = (f === 'usd' ? parseUsdCents(value) : parseAmount(value)) > 0;
          const invalid = totals.invalid.includes(f);
          const inputId = `${id}-${f}`;
          return (
            <div key={f} className="no-pay__row" data-filled={filled || undefined}>
              <label htmlFor={inputId}>
                <Icon />
                {t(`new.pay.${f}`)}
              </label>
              <div className="no-input-group">
                <input
                  id={inputId}
                  className="ui-input"
                  inputMode={f === 'usd' ? 'decimal' : 'numeric'}
                  placeholder="0"
                  autoComplete="off"
                  value={value}
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? `${inputId}-err` : undefined}
                  onChange={(e) => onPay(f, e.target.value)}
                  // Avtomatik naqd ustiga yozish oson bo'lsin: fokusda butun qiymat belgilanadi.
                  onFocus={f === 'cash' ? (e) => e.currentTarget.select() : undefined}
                  onBlur={() => {
                    if (f === 'cash') onCashBlur();
                    else if (f !== 'usd' && parseAmount(value))
                      onPay(f, formatSum(parseAmount(value)));
                  }}
                />
                <span className="no-input-group__addon">{f === 'usd' ? '$' : t('new.som')}</span>
              </div>
              {invalid && (
                <div id={`${inputId}-err`} className="ui-field-error no-pay__note" role="alert">
                  {t(f === 'usd' ? 'new.invalidUsd' : 'new.invalidSom')}
                </div>
              )}
              {f === 'usd' && !invalid && (
                <div className="no-pay__note no-num-font">
                  {usdSom ? t('new.usdToSom', { sum: formatSum(usdSom) }) : t('new.usdHint')}
                </div>
              )}
              {f === 'cash' && !wholesale && (
                <div className="no-pay__note">
                  {draft.cashManual ? <IconPencil /> : <IconBolt />}
                  {t(draft.cashManual ? 'new.cashManual' : 'new.cashAuto')}
                </div>
              )}
            </div>
          );
        })}
        {firmOn && (
          <div className="no-pay__row no-pay__firm">
            <label htmlFor={`${id}-firmName`}>
              {t('new.firmWhich')} <span className="no-required">*</span>
            </label>
            <select
              id={`${id}-firmName`}
              className="ui-input"
              aria-invalid={firmError ? true : undefined}
              aria-required
              value={draft.firmName}
              onChange={(e) => onFirmName(e.target.value)}
            >
              <option value="">{t('new.firmPick')}</option>
              {firms.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            {firmError && (
              <div className="ui-field-error no-pay__note" role="alert">
                {firmError}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="no-verdict" data-state={state} role="status">
        <SummaryIcon />
        <span>
          <Trans
            t={t}
            i18nKey={summary.key}
            values={{ sum: formatSum(diff), paid: formatSum(paid) }}
            components={{ b: <b /> }}
          />
        </span>
      </div>
      <div className="no-lines">
        <div className="no-lines__row">
          <span>{t('new.paid')}</span>
          <span className="no-num-font">{t('drawer.som', { sum: formatSum(paid) })}</span>
        </div>
        <div className="no-lines__row" data-danger={wholesale || undefined}>
          <span>{t(wholesale ? 'new.debtDiff' : 'new.discountDiff')}</span>
          <span className="no-num-font">
            {t('drawer.som', { sum: formatSum(Math.max(0, total - paid)) })}
          </span>
        </div>
      </div>

      <div className="no-online">
        <div className="no-online__head">
          <IconLink />
          {t('new.online')}
          <span className="no-online__badges">
            <Badge>Payme</Badge>
            <Badge>Click</Badge>
          </span>
        </div>
        <p>{t(wholesale ? 'new.onlineTextWholesale' : 'new.onlineText')}</p>
        <Button size="sm" disabled className="no-block-btn">
          <IconCard />
          {t('new.onlineButton')}
        </Button>
      </div>
    </aside>
  );
}
