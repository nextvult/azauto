import { useTranslation } from 'react-i18next';
import { useLocale } from '@/app/preferences';
import type { AnalyticsView } from '../components/AnalyticsLayout';
import { Payments } from '../components/Blocks';
import { Card } from '../components/Card';
import { DailyChart } from '../components/Charts';
import { dec1, rangeLabel } from '../helpers';

/** `/analytics/sales` — Savdo: kunlik savdo summasi va to'lov usullari (namuna). */
export function SalesView({ view }: { view: AnalyticsView }) {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  const { data, range } = view;
  const { daily } = data;
  const months = t('range.months').split(',');
  const isMonth = daily.bucket === 'month';
  const monthOf = (d: string) => months[Number(d.slice(5, 7)) - 1] ?? '';
  const short = t('range.monthsShort').split(',');
  const labels = daily.days.map((d) =>
    isMonth ? (short[Number(d.slice(5, 7)) - 1] ?? '') : String(Number(d.slice(8))),
  );
  const titles = daily.days.map((d) =>
    isMonth ? `${monthOf(d)} ${d.slice(0, 4)}` : rangeLabel(t, d, d),
  );
  const best = daily.current.length ? daily.current.indexOf(Math.max(...daily.current)) : -1;
  return (
    <div className="an-grid">
      <Card
        icon="chart"
        className="an-span-8 an-daily"
        title={t('daily.title')}
        description={t('daily.description')}
        actions={
          <div className="an-legend-inline">
            <span>
              <i className="an-legend-line" />
              <span>{range}</span>
              {`\u00a0${t('daily.current')}`}
            </span>
            <span>
              <i className="an-legend-line an-legend-line--prev" />
              {rangeLabel(t, daily.previousRange.from, daily.previousRange.to)}{' '}
              {t('daily.previous')}
            </span>
          </div>
        }
      >
        <div className="an-card__body an-daily__body">
          <div className="an-daily__scroll">
            <DailyChart
              current={daily.current}
              previous={daily.previous}
              labels={labels}
              titles={titles}
              axisLabel={t(isMonth ? 'daily.axisMonths' : 'daily.axisDays', { range })}
              lastIsToday={!isMonth && daily.days.at(-1) === data.today}
            />
          </div>
        </div>
        <div className="an-daily__summary">
          <span>
            {t('daily.total')} <b>{t('daily.mln', { value: dec1(data.daily.total, locale) })}</b>
          </span>
          <span>
            {t('daily.previousTotal')}{' '}
            <b>{t('daily.mln', { value: dec1(data.daily.previousTotal, locale) })}</b>
          </span>
          <span>
            {t(isMonth ? 'daily.bestMonth' : 'daily.best')}{' '}
            <b>
              {best >= 0 && (daily.current[best] ?? 0) > 0
                ? t('daily.bestValue', {
                    label: titles[best],
                    value: dec1(daily.current[best] ?? 0, locale),
                  })
                : '—'}
            </b>
          </span>
          <span>
            {t('daily.average')}{' '}
            <b>{t('daily.mln', { value: dec1(data.daily.average, locale) })}</b>
          </span>
        </div>
      </Card>
      <Payments payments={data.payments} discounts={data.discounts} usdRate={data.usdRate} />
    </div>
  );
}
