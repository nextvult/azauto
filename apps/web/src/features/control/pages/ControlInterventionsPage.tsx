import { ControlLayout } from '../components/ControlLayout';
import { InterventionsLog } from '../components/InterventionsLog';

/**
 * `/control/interventions` — Aralashuvlar jurnali (HAQIQIY, `GET /interventions`,
 * `interventions.read`). Davr/xodim filtri bu API'da yo'q — filtrsiz.
 */
export default function ControlInterventionsPage() {
  return <ControlLayout filters={false}>{() => <InterventionsLog />}</ControlLayout>;
}
