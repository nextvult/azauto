import { Navigate, useLocation } from 'react-router';
import { usePermission } from '@/auth/usePermission';
import { PayrollLayout } from '../components/PayrollLayout';
import { PayrollView } from '../components/PayrollView';

/**
 * Oylik va davomat › Oylik (maket 17, `#/oylik`): fond, xodimlar jadvali va tanlangan xodim hisobi.
 * Hisobni ko'rish huquqi (`payroll.readAll`) bo'lmasa — o'ziga ochiq birinchi ichki sahifa.
 */
export default function PayrollPage() {
  const canAll = usePermission('payroll.readAll');
  const canAttendance = usePermission('attendance.manage');
  const { search } = useLocation();
  if (!canAll)
    return <Navigate to={`/payroll/${canAttendance ? 'attendance' : 'my'}${search}`} replace />;
  return <PayrollLayout>{(data) => <PayrollView data={data} />}</PayrollLayout>;
}
