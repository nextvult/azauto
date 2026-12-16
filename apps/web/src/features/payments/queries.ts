import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { PAYMENTS_DEMO } from './demo';
import { paymentsKeys } from './keys';
import type { PaymentReceipt, PaymentsDemo } from './types';

/**
 * Namuna ma'lumot (backend moduli yo'q). Haqiqiy API kelganda faqat `queryFn` almashadi.
 * Kesh o'chmaydi (`gcTime: Infinity`): tasdiqlash/bog'lash sahifadan chiqib-qaytganda saqlanadi.
 */
export function usePaymentsDemo() {
  return useQuery({
    queryKey: paymentsKeys.demo,
    queryFn: (): Promise<PaymentsDemo> => Promise.resolve(structuredClone(PAYMENTS_DEMO)),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/** Chek ustidagi lokal amal (tasdiqlash, bog'lash) — faqat keshda, serverga yozilmaydi. */
export function useReceiptUpdate() {
  const qc = useQueryClient();
  return useCallback(
    (id: string, fn: (r: PaymentReceipt) => PaymentReceipt) =>
      qc.setQueryData<PaymentsDemo>(paymentsKeys.demo, (prev) =>
        prev ? { ...prev, receipts: prev.receipts.map((r) => (r.id === id ? fn(r) : r)) } : prev,
      ),
    [qc],
  );
}
