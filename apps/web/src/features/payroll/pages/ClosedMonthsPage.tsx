import { ClosedMonths } from '../components/ClosedMonths';
import { PayrollLayout } from '../components/PayrollLayout';

/** Oylik va davomat › Yopilgan oylar (`/payroll/closed`): qotirilgan hisoblar arxivi — namuna. */
export default function ClosedMonthsPage() {
  return (
    <PayrollLayout monthPicker={false}>{(data) => <ClosedMonths data={data} />}</PayrollLayout>
  );
}
