import { useQuery } from '@tanstack/react-query';
import { PAYMENTS_DEMO } from './demo';
import { paymentsKeys } from './keys';
import type { PaymentsDemo } from './types';

/** Namuna ma'lumot (backend moduli yo'q). Haqiqiy API kelganda faqat `queryFn` almashadi. */
export function usePaymentsDemo() {
  return useQuery({
    queryKey: paymentsKeys.demo,
    queryFn: (): Promise<PaymentsDemo> => Promise.resolve(structuredClone(PAYMENTS_DEMO)),
    staleTime: Infinity,
  });
}
