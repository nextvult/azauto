import { CoachSection } from '../components/Blocks';
import { ControlLayout } from '../components/ControlLayout';

/** `/control/coach` — Suhbat murabbiyi (namuna; AI baholash backendda yo'q). */
export default function ControlCoachPage() {
  return <ControlLayout>{({ coach }) => <CoachSection coach={coach} />}</ControlLayout>;
}
