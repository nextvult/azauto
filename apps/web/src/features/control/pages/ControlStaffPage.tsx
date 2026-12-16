import { ControlLayout } from '../components/ControlLayout';
import { StaffTodaySection } from '../components/StaffToday';

/** `/control/staff` — Xodimlar bugun (namuna): davomat, javoblar, qo'ng'iroqlar, sotuv. */
export default function ControlStaffPage() {
  return <ControlLayout>{({ staffRows }) => <StaffTodaySection rows={staffRows} />}</ControlLayout>;
}
