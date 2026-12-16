import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { PAYROLL_DEMO } from './demo';
import { payrollKeys } from './keys';
import type { PayrollData } from './types';

/**
 * Oy hisobi. Backend moduli yo'q — `queryFn` namunani qaytaradi (faqat namuna oyida; boshqa oyda
 * `null` — «ma'lumot yo'q»). Haqiqiy API kelganda shu yerda `api.get('/payroll/...')` bo'ladi.
 */
export function usePayrollMonth(ym: string) {
  return useQuery({
    queryKey: payrollKeys.month(ym),
    queryFn: (): Promise<PayrollData | null> =>
      Promise.resolve(ym === PAYROLL_DEMO.month ? structuredClone(PAYROLL_DEMO) : null),
    staleTime: Infinity,
    // Oy almashganda eski oy ko'rinib turadi (`Refreshing`), bo'sh skelet emas.
    placeholderData: keepPreviousData,
  });
}

/**
 * Namuna ustidagi amal (jarima, tuzatish, oyni yopish…): faqat lokal keshda, serverga yozilmaydi.
 */
export function usePayrollLocalUpdate(ym: string) {
  const qc = useQueryClient();
  return (fn: (d: PayrollData) => void) =>
    qc.setQueryData<PayrollData | null>(payrollKeys.month(ym), (prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
}
