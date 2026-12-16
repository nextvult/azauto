import { MyPayView } from '../components/MyPayView';
import { PayrollLayout } from '../components/PayrollLayout';

/** Oylik va davomat › Mening oyligim (`/payroll/my`): xodimning o'z hisobi — namuna. */
export default function MyPayPage() {
  return <PayrollLayout>{(data) => <MyPayView data={data} />}</PayrollLayout>;
}
