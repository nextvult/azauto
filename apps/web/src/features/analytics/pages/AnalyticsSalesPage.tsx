import { useTranslation } from 'react-i18next';
import { useLocale } from '@/app/preferences';
import { AnalyticsLayout } from '../components/AnalyticsLayout';
import { Payments } from '../components/Blocks';
import { Card } from '../components/Card';
import { DailyChart } from '../components/Charts';
import { dayMonth, dec1, pick } from '../helpers';

/** `/analytics/sales` — Savdo: kunlik savdo summasi va to'lov usullari (namuna). */
export default function AnalyticsSalesPage() {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  return (
    <AnalyticsLayout>
      {({ data, range }) => (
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
                  {pick(data.daily.previousLabel, locale)} {t('daily.previous')}
                </span>
              </div>
            }
          >
            <div className="an-card__body an-daily__body">
              <div className="an-daily__scroll">
                <DailyChart
                  current={data.daily.current}
                  previous={data.daily.previous}
                  firstDay={1}
                  axisLabel={pick(data.daily.axisLabel, locale)}
                />
              </div>
            </div>
            <div className="an-daily__summary">
              <span>
                {t('daily.total')}{' '}
                <b>{t('daily.mln', { value: dec1(data.daily.total, locale) })}</b>
              </span>
              <span>
                {t('daily.previousTotal')}{' '}
                <b>{t('daily.mln', { value: dec1(data.daily.previousTotal, locale) })}</b>
              </span>
              <span>
                {t('daily.best')}{' '}
                <b>
                  {(() => {
                    const values = data.daily.current;
                    const i = values.indexOf(Math.max(...values));
                    return t('daily.bestValue', {
                      day: i + 1,
                      month: dayMonth(t, data.today),
                      value: dec1(values[i] ?? 0, locale),
                    });
                  })()}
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
      )}
    </AnalyticsLayout>
  );
}
