import { AttendanceView } from '../components/AttendanceView';
import { PayrollLayout } from '../components/PayrollLayout';

/** Oylik va davomat › Davomat (`/payroll/attendance`): kunlik jadval, bugun, qoidalar — namuna. */
export default function PayrollAttendancePage() {
  return <PayrollLayout>{(data) => <AttendanceView data={data} />}</PayrollLayout>;
}
