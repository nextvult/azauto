import { ControlLayout } from '../components/ControlLayout';
import { SystemStatusSection } from '../components/Overlays';

/** `/control/system` — Tizim holati (namuna): xizmatlar, hisoblar, zaxira nusxa tekshiruvlari. */
export default function ControlSystemPage() {
  return (
    <ControlLayout filters={false}>
      {({ data }) => <SystemStatusSection system={data.system} />}
    </ControlLayout>
  );
}
