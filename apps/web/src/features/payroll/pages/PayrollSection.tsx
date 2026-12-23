import { Navigate, useLocation } from 'react-router';
import { usePermission } from '@/auth/usePermission';
import { AttendanceView } from '../components/AttendanceView';
import { ClosedMonths } from '../components/ClosedMonths';
import { MyPayView } from '../components/MyPayView';
import { PayrollLayout, type PayrollTab } from '../components/PayrollLayout';
import { PayrollView } from '../components/PayrollView';

function tabOf(pathname: string): PayrollTab {
  const last = pathname.replace(/\/+$/, '').split('/').pop();
  return last === 'attendance' || last === 'my' || last === 'closed' ? last : 'payroll';
}

/**
 * Oylik va davomat bo'limi (`/payroll`, `/payroll/attendance`, `/payroll/my`, `/payroll/closed`) —
 * hamma marshrut SHU komponentni beradi (sahifa modullari qayta eksport qiladi): tab almashganda
 * sarlavha, tablar va oy tanlagich qayta mount bo'lmaydi, faqat pastki mazmun yumshoq almashadi.
 * Oylik hisobi (`payroll.readAll`) bo'lmasa `/payroll` o'ziga ochiq birinchi ichki sahifaga o'tadi.
 */
export default function PayrollSection() {
  const { pathname, search } = useLocation();
  const canAll = usePermission('payroll.readAll');
  const canAttendance = usePermission('attendance.manage');
  const tab = tabOf(pathname);
  if (tab === 'payroll' && !canAll)
    return <Navigate to={`/payroll/${canAttendance ? 'attendance' : 'my'}${search}`} replace />;
  return (
    <PayrollLayout tab={tab}>
      {(data) =>
        tab === 'closed' ? (
          <ClosedMonths data={data} />
        ) : tab === 'my' ? (
          <MyPayView data={data} />
        ) : tab === 'attendance' ? (
          <AttendanceView data={data} />
        ) : (
          <PayrollView data={data} />
        )
      }
    </PayrollLayout>
  );
}
