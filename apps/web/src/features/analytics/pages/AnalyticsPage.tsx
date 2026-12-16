import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { useLocale } from '@/app/preferences';
import { AnalyticsLayout } from '../components/AnalyticsLayout';
import { Insights } from '../components/Blocks';
import { Kpis } from '../components/Kpis';
import { dec1, num } from '../helpers';
import { AnIcon, type AnIconName } from '../icons';

type Jump = { to: string; icon: AnIconName; title: string; hint: string; value: string };

/**
 * `/analytics` — Analitika, umumiy ko'rinish (maket `#/analitika` boshi): ko'rsatkichlar, xulosa
 * va ichki sahifalarga havolalar. Ma'lumot hozircha namuna (`demo.ts`).
 */
export default function AnalyticsPage() {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  const { search } = useLocation();
  return (
    <AnalyticsLayout>
      {({ data, filter, context }) => {
        const rows = data.staffRows.filter((r) => !filter.staffId || r.id === filter.staffId);
        const jumps: Jump[] = [
          {
            to: '/analytics/sales',
            icon: 'chart',
            title: t('pages.sales'),
            hint: t('pages.salesHint'),
            value: t('daily.mln', { value: dec1(data.daily.total, locale) }),
          },
          {
            to: '/analytics/funnel',
            icon: 'filter',
            title: t('pages.funnel'),
            hint: t('pages.funnelHint'),
            value: t('pages.funnelValue', {
              won: num(data.funnel.won.count, locale),
              lost: num(data.funnel.lost.count, locale),
            }),
          },
          {
            to: '/analytics/staff',
            icon: 'staff',
            title: t('pages.staff'),
            hint: t('pages.staffHint'),
            value: t('pages.staffValue', { count: rows.length }),
          },
        ];
        return (
          <>
            <Kpis kpi={data.kpi} />
            <Insights insights={data.insights} context={context} />
            <nav className="an-jumps" aria-label={t('pages.moreLabel')}>
              {jumps.map((j) => (
                <Link key={j.to} to={`${j.to}${search}`} className="an-jump">
                  <span className="an-jump__icon" aria-hidden="true">
                    <AnIcon name={j.icon} />
                  </span>
                  <span className="an-jump__text">
                    <b>{j.title}</b>
                    <span>{j.hint}</span>
                  </span>
                  <span className="an-jump__value">{j.value}</span>
                  <span className="an-jump__more">{t('pages.open')} →</span>
                </Link>
              ))}
            </nav>
          </>
        );
      }}
    </AnalyticsLayout>
  );
}
