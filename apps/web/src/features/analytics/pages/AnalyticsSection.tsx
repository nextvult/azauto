import { useLocation } from 'react-router';
import { AnalyticsLayout } from '../components/AnalyticsLayout';
import type { AnalyticsSkeletonVariant } from '../components/AnalyticsSkeleton';
import { FunnelView } from '../views/FunnelView';
import { OverviewView } from '../views/OverviewView';
import { SalesView } from '../views/SalesView';
import { StaffView } from '../views/StaffView';

/** Yo'l → ichki ko'rinish (`/analytics`, `/analytics/sales|funnel|staff`). */
function viewOf(pathname: string): AnalyticsSkeletonVariant {
  const m = /\/analytics\/(sales|funnel|staff)\/?$/.exec(pathname);
  return (m?.[1] as AnalyticsSkeletonVariant | undefined) ?? 'overview';
}

/**
 * Analitika bo'limi — to'rtala marshrut SHU komponentni beradi (`AnalyticsPage`,
 * `AnalyticsSalesPage`, `AnalyticsFunnelPage`, `AnalyticsStaffPage` uni qayta eksport qiladi).
 * Router bir xil komponentni qayta yaratmaydi: tab almashganda sarlavha, tablar va filtr qatori
 * joyida qoladi (fokus va sana qoralamasi saqlanadi), faqat pastki mazmun yumshoq almashadi.
 */
export default function AnalyticsSection() {
  const view = viewOf(useLocation().pathname);
  return (
    <AnalyticsLayout skeleton={view}>
      {(v) =>
        view === 'sales' ? (
          <SalesView view={v} />
        ) : view === 'funnel' ? (
          <FunnelView view={v} />
        ) : view === 'staff' ? (
          <StaffView view={v} />
        ) : (
          <OverviewView view={v} />
        )
      }
    </AnalyticsLayout>
  );
}
