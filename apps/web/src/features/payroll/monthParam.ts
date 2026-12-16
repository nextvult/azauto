import { useSearchParams } from 'react-router';
import { PAYROLL_DEMO, PAYROLL_MONTHS } from './demo';

/** Xronologik oylar (ro'yxatdagi ko'rinish tartibidan qat'i nazar). */
export const CHRONO: string[] = PAYROLL_MONTHS.flatMap((m) => (m === null ? [] : [m])).sort();

/** Tanlangan oy — URL'da (`?oy=2026-11`): F5 va ichki sahifalar orasida saqlanadi. */
export function usePayrollMonthParam(): [string, (ym: string) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('oy');
  const month = raw && CHRONO.includes(raw) ? raw : PAYROLL_DEMO.month;
  const set = (ym: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (ym === PAYROLL_DEMO.month) next.delete('oy');
        else next.set('oy', ym);
        return next;
      },
      { replace: true },
    );
  return [month, set];
}
