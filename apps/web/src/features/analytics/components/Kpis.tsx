import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useLocale } from '@/app/preferences';
import type { AnalyticsReport } from '../demo';
import { dec1, num } from '../helpers';
import { AnIcon, type AnIconName } from '../icons';
import { Sparkline } from './Charts';

function Delta({ value, suffix }: { value: number; suffix: ReactNode }) {
  const up = value >= 0;
  return (
    <span className={up ? 'an-delta an-delta--good' : 'an-delta an-delta--bad'}>
      <AnIcon name={up ? 'trendUp' : 'trendDown'} />
      {up ? '+' : '−'}
      {suffix}
    </span>
  );
}

function StatHead({ icon, children }: { icon: AnIconName; children: ReactNode }) {
  return (
    <h3 className="an-stat__name">
      <span className="an-stat__icon">
        <AnIcon name={icon} />
      </span>
      {children}
    </h3>
  );
}

/** 4 ta KPI kartasi (maket `#an-kpi`). */
export function Kpis({ kpi }: { kpi: AnalyticsReport['kpi'] }) {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  const { leads, sold, conversion, revenue } = kpi;
  const conversionSpark = leads.spark.map((m, i) => ((sold.spark[i] ?? 0) / (m || 1)) * 100);
  const pct = (v: number) => `${dec1(Math.abs(v), locale)}%`;

  return (
    <div className="an-kpis">
      <article className="an-stat">
        <StatHead icon="chat">{t('kpi.leads')}</StatHead>
        <div className="an-stat__row">
          <div className="an-stat__value">{num(leads.value, locale)}</div>
          <Sparkline values={leads.spark} />
        </div>
        <p className="an-stat__note">
          <Delta value={leads.deltaPct} suffix={pct(leads.deltaPct)} />{' '}
          {t('kpi.prevCount', { value: num(leads.previous, locale) })}
        </p>
        <p className="an-stat__note an-stat__note--end">{t('kpi.leadsHint')}</p>
      </article>

      <article className="an-stat">
        <StatHead icon="checkDouble">{t('kpi.sold')}</StatHead>
        <div className="an-stat__row">
          <div className="an-stat__value">{num(sold.value, locale)}</div>
          <Sparkline values={sold.spark} />
        </div>
        <p className="an-stat__note">
          <Delta value={sold.deltaPct} suffix={pct(sold.deltaPct)} />{' '}
          {t('kpi.prevCount', { value: num(sold.previous, locale) })}
        </p>
        <p className="an-stat__note an-stat__note--end">{t('kpi.soldHint')}</p>
      </article>

      <article className="an-stat">
        <StatHead icon="percent">{t('kpi.conversion')}</StatHead>
        <div className="an-stat__row">
          <div className="an-stat__value">
            {num(conversion.value, locale)}
            <small>%</small>
          </div>
          <Sparkline values={conversionSpark} />
        </div>
        <p className="an-stat__note">
          <Delta
            value={conversion.deltaPt}
            suffix={t('kpi.points', { value: dec1(Math.abs(conversion.deltaPt), locale) })}
          />{' '}
          {t('kpi.prevPercent', { value: num(conversion.previous, locale) })}
        </p>
        <p className="an-stat__note an-stat__note--end">
          {t('kpi.conversionHint', {
            sold: num(sold.value, locale),
            leads: num(leads.value, locale),
          })}
        </p>
      </article>

      <article className="an-stat">
        <StatHead icon="money">{t('kpi.revenue')}</StatHead>
        <div className="an-stat__row">
          <div className="an-stat__value">
            {num(revenue.value, locale)}
            <small>{t('kpi.som')}</small>
          </div>
        </div>
        <div className="an-stat__row an-stat__row--center">
          <p className="an-stat__note">
            <Delta value={revenue.deltaPct} suffix={pct(revenue.deltaPct)} />{' '}
            {t('kpi.prevAmount', { value: num(revenue.previous, locale) })}
          </p>
          <Sparkline values={revenue.spark} small />
        </div>
        <p className="an-stat__check">
          <span>
            <Trans
              t={t}
              i18nKey="kpi.orders"
              values={{ count: num(revenue.orders, locale) }}
              components={{ b: <b /> }}
            />
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <Trans
              t={t}
              i18nKey="kpi.avgCheck"
              values={{ value: num(revenue.avgCheck, locale) }}
              components={{ b: <b /> }}
            />
          </span>
          <Delta value={revenue.avgCheckDeltaPct} suffix={pct(revenue.avgCheckDeltaPct)} />
        </p>
      </article>
    </div>
  );
}
