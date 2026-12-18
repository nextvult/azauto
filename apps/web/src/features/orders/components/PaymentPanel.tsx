import type { Segment } from '@azauto/shared';
import { useId, type ComponentType } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { CASH, type Draft, type DraftTotals, type LocalState, type PaymentMethod } from '../draft';
import {
  IconBolt,
  IconCard,
  IconCash,
  IconCheck,
  IconInfo,
  IconPencil,
  IconSend,
  IconShop,
  IconWallet,
  IconWarning,
} from '../icons';
import { amountOf, formatRate, formatSum, inputTiyin, tiyinToUsd } from '../money';
import '../payment.css';

const ICON: Record<string, ComponentType> = {
  CASH: IconCash,
  USD: IconCash,
  CARD: IconCard,
  CLICK: IconWallet,
  TRANSFER: IconSend,
  FIRM: IconShop,
};

const VERDICT: Record<LocalState, { icon: ComponentType; key: string }> = {
  empty: { icon: IconInfo, key: 'new.saveBlockedEmpty' },
  over: { icon: IconWarning, key: 'new.state.over' },
  zero: { icon: IconWarning, key: 'new.state.zero' },
  full: { icon: IconCheck, key: 'new.state.full' },
  debt: { icon: IconWarning, key: 'new.state.debt' },
  discount: { icon: IconInfo, key: 'new.state.discount' },
};

export type PaymentPanelProps = {
  segment: Segment;
  draft: Draft;
  totals: DraftTotals;
  /** Jonli xulosa holati: server hisobi (4.8.2) kelgan bo'lsa shu, aks holda ekrandagi hisob. */
  state: LocalState;
  rate: string;
  methods: readonly PaymentMethod[];
  firms: readonly { code: string; name: string }[];
  priceType: string | null;
  firmError?: string | undefined;
  onPay: (method: string, value: string) => void;
  onCashBlur: () => void;
  onFirm: (code: string) => void;
};

/**
 * To'lov va hisob (manba 2.2, 7–8-qadam; 3.1, 4-qadam): usullar `orders.paymentMethods`
 * sozlamasidan, aralash bo'lishi mumkin. Donada «Naqd» avtomatik qolgan summaga; optomda to'lov
 * ixtiyoriy, qolgani nasiya. Dollar buyurtma kursida so'mga aylanadi.
 */
export function PaymentPanel({
  segment,
  draft,
  totals,
  state,
  rate,
  methods,
  firms,
  priceType,
  firmError,
  onPay,
  onCashBlur,
  onFirm,
}: PaymentPanelProps) {
  const { t } = useTranslation('orders');
  const id = useId();
  const wholesale = segment === 'WHOLESALE';
  const { diff, paid, total } = totals;
  const firmOn = methods.some(
    (m) => m.requiresFirm && inputTiyin(draft.pay[m.code] ?? '', m.currency, rate) > 0n,
  );
  const v = VERDICT[state];
  const VerdictIcon = v.icon;
  const verdictKey = state === 'over' && wholesale ? 'new.state.overWholesale' : v.key;

  return (
    <aside className="no-aside" aria-label={t('new.step5')}>
      <div className="no-block__head no-aside__head">
        <h3 className="no-block__name">
          <span className="no-step">5</span>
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
        {wholesale && priceType && (
          <div className="no-calc__row">
            <span>{t('new.sumPriceType')}</span>
            <span>{priceType}</span>
          </div>
        )}
        <div className="no-calc__row">
          <span>{t('new.sumRate')}</span>
          <span className="no-num-font">{t('new.rateValue', { rate: formatRate(rate) })}</span>
        </div>
        <div className="no-calc__total">
          <span>{t('new.total')}</span>
          <div className="no-calc__value" aria-live="polite">
            <b>
              {formatSum(total)} <small>{t('new.som')}</small>
            </b>
            <span>{t('new.approxUsd', { usd: formatSum(tiyinToUsd(total, rate)) })}</span>
          </div>
        </div>
      </div>

      <div className="no-pay-title">
        {t('new.payTypes')}
        <span>{t(wholesale ? 'new.payTypesHintWholesale' : 'new.payTypesHint')}</span>
      </div>
      <div className="no-pay">
        {methods.map((m) => {
          const Icon = ICON[m.code] ?? IconCash;
          const value = m.code === CASH ? totals.cashShown : (draft.pay[m.code] ?? '');
          const filled = !!amountOf(value, m.currency) && inputTiyin(value, m.currency, rate) > 0n;
          const invalid = totals.invalid.includes(m.code);
          const inputId = `${id}-${m.code}`;
          const usd = m.currency === 'USD';
          const usdSom = usd ? inputTiyin(value, 'USD', rate) : 0n;
          return (
            <div key={m.code} className="no-pay__row" data-filled={filled || undefined}>
              <label htmlFor={inputId}>
                <Icon />
                {m.name}
              </label>
              <div className="no-input-group">
                <input
                  id={inputId}
                  className="ui-input"
                  inputMode={usd ? 'decimal' : 'numeric'}
                  placeholder="0"
                  autoComplete="off"
                  value={value}
                  aria-invalid={invalid || undefined}
                  aria-describedby={invalid ? `${inputId}-err` : undefined}
                  onChange={(e) => onPay(m.code, e.target.value)}
                  // Avtomatik naqd ustiga yozish oson bo'lsin: fokusda butun qiymat belgilanadi.
                  onFocus={m.code === CASH ? (e) => e.currentTarget.select() : undefined}
                  onBlur={m.code === CASH ? onCashBlur : undefined}
                />
                <span className="no-input-group__addon">{usd ? '$' : t('new.som')}</span>
              </div>
              {invalid && (
                <div id={`${inputId}-err`} className="ui-field-error no-pay__note" role="alert">
                  {t(usd ? 'new.invalidUsd' : 'new.invalidSom')}
                </div>
              )}
              {usd && !invalid && (
                <div className="no-pay__note no-num-font">
                  {usdSom > 0n ? t('new.usdToSom', { sum: formatSum(usdSom) }) : t('new.usdHint')}
                </div>
              )}
              {m.code === CASH && !wholesale && (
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
            <label htmlFor={`${id}-firm`}>
              {t('new.firmWhich')} <span className="no-required">*</span>
            </label>
            <select
              id={`${id}-firm`}
              className="ui-input"
              aria-invalid={firmError ? true : undefined}
              aria-required
              value={draft.firmCode}
              onChange={(e) => onFirm(e.target.value)}
            >
              <option value="">{t('new.firmPick')}</option>
              {firms.map((f) => (
                <option key={f.code} value={f.code}>
                  {f.name}
                </option>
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
        <VerdictIcon />
        <span>
          <Trans
            t={t}
            i18nKey={verdictKey}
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
            {t('drawer.som', { sum: formatSum(total > paid ? total - paid : 0n) })}
          </span>
        </div>
      </div>
    </aside>
  );
}
