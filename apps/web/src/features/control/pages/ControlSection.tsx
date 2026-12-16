import { useLocation } from 'react-router';
import { AlertsSection, CoachSection } from '../components/Blocks';
import { ControlLayout } from '../components/ControlLayout';
import type { ControlSkeletonVariant } from '../components/ControlSkeleton';
import { InterventionsLog } from '../components/InterventionsLog';
import { SystemStatusSection } from '../components/Overlays';
import { StaffTodaySection } from '../components/StaffToday';
import { OverviewView } from '../views/OverviewView';

/** Yo'l → ichki ko'rinish (`/control`, `/control/staff|alerts|interventions|coach|system`). */
function viewOf(pathname: string): ControlSkeletonVariant {
  const m = /\/control\/(staff|alerts|interventions|coach|system)\/?$/.exec(pathname);
  return (m?.[1] as ControlSkeletonVariant | undefined) ?? 'overview';
}

/**
 * Xodim nazorati bo'limi — oltala marshrut SHU komponentni beradi (`Control*Page` fayllari uni
 * qayta eksport qiladi; ruxsatlar marshrut `handle` ida, o'zgarmagan). Router bir xil komponentni
 * qayta yaratmaydi: tab almashganda sarlavha, tablar va filtr qatori joyida qoladi, faqat pastki
 * mazmun yumshoq almashadi.
 * - `/control/interventions` — HAQIQIY jurnal (`GET /interventions`); davr/xodim filtri bu API'da
 *   yo'q, `/control/system` ham filtrsiz.
 */
export default function ControlSection() {
  const view = viewOf(useLocation().pathname);
  return (
    <ControlLayout skeleton={view} filters={view !== 'interventions' && view !== 'system'}>
      {(v) => {
        switch (view) {
          case 'staff':
            return <StaffTodaySection rows={v.staffRows} />;
          case 'alerts':
            return <AlertsSection alerts={v.alerts} />;
          case 'interventions':
            return <InterventionsLog />;
          case 'coach':
            return <CoachSection coach={v.coach} />;
          case 'system':
            return <SystemStatusSection system={v.data.system} />;
          default:
            return <OverviewView view={v} />;
        }
      }}
    </ControlLayout>
  );
}
