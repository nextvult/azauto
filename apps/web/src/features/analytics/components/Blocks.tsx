import { useState, type CSSProperties } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocale } from '@/app/preferences';
import type { AnalyticsReport, FunnelStage } from '../demo';
import { dec1, num, pick } from '../helpers';
import { AnIcon } from '../icons';
import { Card } from './Card';
import { RichText } from './RichText';

const pctWidth = (part: number, whole: number): CSSProperties => ({
  width: `${whole > 0 ? Math.max(0, (part / whole) * 100).toFixed(1) : 0}%`,
});

/** «Xulosa va maslahat» — 2 ustunli ro'yxat. */
export function Insights({
  insights,
  context,
}: {
  insights: AnalyticsReport['insights'];
  context: string;
}) {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  return (
    <Card
      icon="bolt"
      className="an-insights-card"
      title={t('insights.title')}
      description={
        <>
          {t('insights.description')} <span>{context}</span>
        </>
      }
    >
      <ul className="an-insights">
        {insights.map((it, i) => (
          <li key={i}>
            <span className={`an-insights__icon an-insights__icon--${it.tone}`}>
              <AnIcon name={it.icon} />
            </span>
            <div>
              <span className="an-insights__label">{pick(it.label, locale)}</span>
              <RichText text={pick(it.text, locale)} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** «Voronka»: bosqichlar, ajratgich, Sotildi / Olmadi. */
export function Funnel({
  funnel,
  span = 'an-span-4',
}: {
  funnel: AnalyticsReport['funnel'];
  span?: string;
}) {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  const max = Math.max(...funnel.stages.map((s) => s.count), funnel.won.count, funnel.lost.count);
  const row = (s: FunnelStage, cls: string, final?: 'won' | 'lost') => (
    <li
      key={s.key}
      className={final ? `an-funnel__row an-funnel__row--${final}` : 'an-funnel__row'}
    >
      <span className="an-funnel__name">
        {final && <AnIcon name={final === 'won' ? 'check' : 'x'} />}
        {pick(s.name, locale)}
      </span>
      <span className="an-funnel__num">
        <b>{num(s.count, locale)}</b>
        <span>{dec1(s.sharePct, locale)}%</span>
      </span>
      <span className="an-funnel__track" aria-hidden="true">
        <span className={`an-funnel__bar ${cls}`} style={pctWidth(s.count, max)} />
      </span>
    </li>
  );
  return (
    <Card
      icon="filter"
      className={span}
      title={t('funnel.title')}
      description={t('funnel.description', { total: num(funnel.total, locale) })}
      footer={
        <div className="an-foot-text">
          <div className="an-legend-row">
            <span>
              <i className="an-legend-dot an-legend-dot--accent" />
              {t('funnel.inProgress')}
            </span>
            <span>
              <i className="an-legend-dot an-legend-dot--success" />
              {t('funnel.won')}
            </span>
            <span>
              <i className="an-legend-dot an-legend-dot--attention" />
              {t('funnel.lost')}
            </span>
          </div>
          {t('funnel.hint')}
        </div>
      }
    >
      <div className="an-card__body">
        <ul className="an-funnel">
          {funnel.stages.map((s, i) => row(s, `an-funnel__bar--t${Math.min(i + 1, 5)}`))}
          <li className="an-funnel__sep" aria-hidden="true" />
          {row(funnel.won, 'an-funnel__bar--won', 'won')}
          {row(funnel.lost, 'an-funnel__bar--lost', 'lost')}
        </ul>
      </div>
    </Card>
  );
}

/** «Mijozlar qayerdan keldi»: manba, ustun (murojaat ichida sotilgan qism), izoh. */
export function Sources({
  sources,
  totals,
  span = 'an-span-7',
  limit,
}: {
  sources: AnalyticsReport['sources'];
  totals: { leads: number; sold: number; amount: number };
  /** Grid ustun kengligi (sahifaga qarab). */
  span?: string;
  /** Boshida shuncha manba (eng ko'p murojaatlilar), qolgani «Yana N ta» bilan yoyiladi. */
  limit?: number;
}) {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const maxLeads = Math.max(...sources.map((s) => s.leads), 1);
  const sorted = limit ? [...sources].sort((a, b) => b.leads - a.leads) : sources;
  const hidden = limit && !expanded ? Math.max(0, sorted.length - limit) : 0;
  const shown = hidden ? sorted.slice(0, limit) : sorted;
  return (
    <Card
      icon="pin"
      className={span}
      title={t('sources.title')}
      description={t('sources.description')}
      actions={
        <div className="an-legend-inline">
          <span>
            <i className="an-legend-sq an-legend-sq--soft" />
            {t('sources.leads')}
          </span>
          <span>
            <i className="an-legend-sq" />
            {t('sources.sold')}
          </span>
        </div>
      }
      footer={
        <div className="an-foot-text">
          {t('sources.footer', {
            leads: num(totals.leads, locale),
            sold: num(totals.sold, locale),
            amount: num(totals.amount, locale),
          })}
        </div>
      }
    >
      <div className="an-card__body">
        <div className="an-sources">
          <div className="an-sources__head" aria-hidden="true">
            <span>{t('sources.colSource')}</span>
            <span>{t('sources.colStats')}</span>
          </div>
          <ul id="an-sources-list">
            {shown.map((s, i) => {
              const pct = s.leads ? Math.round((s.sold / s.leads) * 100) : 0;
              return (
                <li
                  key={s.key}
                  className="an-sources__row"
                  data-extra={limit && i >= limit ? '' : undefined}
                >
                  <span className="an-sources__name">
                    <AnIcon name={s.icon} />
                    <span>{pick(s.name, locale)}</span>
                  </span>
                  <span className="an-sources__line">
                    <span
                      className="an-sources__bar"
                      aria-hidden="true"
                      style={{ width: `${((s.leads / maxLeads) * 100 * 0.34).toFixed(1)}%` }}
                    >
                      <i style={pctWidth(s.sold, s.leads)} />
                    </span>
                    <span className="an-sources__count">{num(s.leads, locale)}</span>
                    <span className="an-sources__note">
                      <Trans
                        t={t}
                        i18nKey="sources.row"
                        values={{
                          sold: num(s.sold, locale),
                          pct,
                          amount: num(s.amount, locale),
                        }}
                        components={{ b: <b /> }}
                      />
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          {limit && sorted.length > limit && (
            <button
              type="button"
              className="an-sources__more"
              aria-expanded={expanded}
              aria-controls="an-sources-list"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? t('sources.less') : t('sources.more', { n: sorted.length - limit })}
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}

/** «Nega olmadi»: sabablar, eng ko'pi ajratilgan. */
export function Reasons({
  reasons,
  lost,
  span = 'an-span-5',
}: {
  reasons: AnalyticsReport['reasons'];
  lost: number;
  span?: string;
}) {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  const max = Math.max(...reasons.map((r) => r.count), 1);
  return (
    <Card
      icon="x"
      className={span}
      title={t('reasons.title')}
      description={t('reasons.description', { count: num(lost, locale) })}
      footer={<div className="an-foot-text">{t('reasons.hint')}</div>}
    >
      <div className="an-card__body">
        <ul className="an-reasons">
          {reasons.map((r, i) => (
            <li
              key={r.key}
              className={
                i === 0
                  ? 'an-reasons__row an-reasons__row--top'
                  : r.key === 'none'
                    ? 'an-reasons__row an-reasons__row--none'
                    : 'an-reasons__row'
              }
            >
              <span className="an-reasons__name">
                <span>{pick(r.name, locale)}</span>
              </span>
              <span className="an-reasons__num">
                <b>{num(r.count, locale)}</b>
                <span>{dec1(r.sharePct, locale)}%</span>
              </span>
              <span className="an-reasons__track" aria-hidden="true">
                <i style={pctWidth(r.count, max)} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

/** «To'lov usullari»: summa bo'yicha kamayib, chegirma va kurs. */
export function Payments({
  payments,
  discounts,
  usdRate,
  span = 'an-span-4',
}: Pick<AnalyticsReport, 'payments' | 'discounts' | 'usdRate'> & { span?: string }) {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  const max = Math.max(...payments.map((p) => p.amount), 1);
  return (
    <Card
      icon="card"
      className={span}
      title={t('payments.title')}
      description={t('payments.description')}
    >
      <div className="an-card__body">
        <ul className="an-pay">
          {payments.map((p) => (
            <li key={p.key} className="an-pay__row">
              <span className="an-pay__name">
                {pick(p.name, locale)}
                {p.note && <small>{p.note}</small>}
              </span>
              <span className="an-pay__sum">{num(p.amount, locale)}</span>
              <span className="an-pay__track" aria-hidden="true">
                <i style={pctWidth(p.amount, max)} />
              </span>
            </li>
          ))}
        </ul>
        <dl className="an-pay__extra">
          <div>
            <dt>{t('payments.discounts')}</dt>
            <dd>{t('payments.amountSom', { value: num(discounts, locale) })}</dd>
          </div>
          <div>
            <dt>{t('payments.rate')}</dt>
            <dd>{t('payments.rateValue', { value: num(usdRate, locale) })}</dd>
          </div>
        </dl>
      </div>
    </Card>
  );
}
