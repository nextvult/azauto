import { AlertsSection } from '../components/Blocks';
import { ControlLayout } from '../components/ControlLayout';

/** `/control/alerts` — Ogohlantirishlar (namuna): 15+ daqiqa javobsiz suhbatlar. */
export default function ControlAlertsPage() {
  return <ControlLayout>{({ alerts }) => <AlertsSection alerts={alerts} />}</ControlLayout>;
}
