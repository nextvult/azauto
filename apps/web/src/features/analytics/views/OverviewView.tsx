import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { useLocale } from '@/app/preferences';
import type { AnalyticsView } from '../components/AnalyticsLayout';
import { Insights } from '../components/Blocks';
import { Kpis } from '../components/Kpis';
import { dec1, num } from '../helpers';
import { AnIcon, type AnIconName } from '../icons';

type Jump = { to: string; icon: AnIconName; title: string; value: string };

/**
 * `/analytics` — Analitika, umumiy ko'rinish (maket `#/analitika` boshi): ko'rsatkichlar, xulosa
 * va ichki sahifalarga havolalar. Ma'lumot hozircha namuna (`demo.ts`).
 */
export function OverviewView({ view }: { view: AnalyticsView }) {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  const { search } = useLocation();
  const { data, filter } = view;
  const rows = data.staffRows.filter((r) => !filter.staffId || r.id === filter.staffId);
  const jumps: Jump[] = [
    {
      to: '/analytics/sales',
      icon: 'chart',
      title: t('pages.sales'),
      value: t('daily.mln', { value: dec1(data.daily.total, locale) }),
    },
    {
      to: '/analytics/funnel',
      icon: 'filter',
      title: t('pages.funnel'),
      value: t('pages.funnelValue', {
        won: num(data.funnel.won.count, locale),
        lost: num(data.funnel.lost.count, locale),
      }),
    },
    {
      to: '/analytics/staff',
      icon: 'staff',
      title: t('pages.staff'),
      value: t('pages.staffValue', { count: rows.length }),
    },
  ];
  return (
    <>
      <Kpis kpi={data.kpi} />
      <Insights insights={data.insights} />
      <nav className="an-jumps" aria-label={t('pages.moreLabel')}>
        {jumps.map((j) => (
          <Link key={j.to} to={`${j.to}${search}`} className="an-jump">
            <span className="an-jump__icon" aria-hidden="true">
              <AnIcon name={j.icon} />
            </span>
            <span className="an-jump__text">
              <b>{j.title}</b>
            </span>
            <span className="an-jump__value">{j.value}</span>
            <span className="an-jump__more">{t('pages.open')} →</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
