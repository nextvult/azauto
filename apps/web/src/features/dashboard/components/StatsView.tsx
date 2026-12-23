import { BottomRow } from './BottomRow';
import { zonedParts } from '../format';
import { useDashboardDemo } from '../queries';
import { useDashClock } from '../useDashClock';

/** `/dashboard/stats` mazmuni — Statistika: haftalik savdo, murojaat kanallari, oxirgi buyurtmalar (namuna). */
export function StatsView() {
  const clock = useDashClock();
  const demo = useDashboardDemo().data;
  const weekday = zonedParts(new Date(clock.now), clock.timeZone).weekday;

  return <BottomRow demo={demo} todayWeekday={weekday} />;
}
