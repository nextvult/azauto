import { useTranslation } from 'react-i18next';
import { BottomRow } from '../components/BottomRow';
import { DashLayout } from '../components/DashLayout';
import { zonedParts } from '../format';
import { useDashboardDemo } from '../queries';
import { useDashClock } from '../useDashClock';

/** `/dashboard/stats` — Statistika: haftalik savdo, murojaat kanallari, oxirgi buyurtmalar (namuna). */
export default function DashboardStatsPage() {
  const { t } = useTranslation('dashboard');
  const clock = useDashClock();
  const demo = useDashboardDemo().data;
  const weekday = zonedParts(new Date(clock.now), clock.timeZone).weekday;

  return (
    <DashLayout description={t('pages.statsHint')}>
      <BottomRow demo={demo} todayWeekday={weekday} />
    </DashLayout>
  );
}
