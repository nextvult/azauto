import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DELIVERY_DEMO } from './demo';
import { deliveryKeys } from './keys';
import type { DeliveryDemo } from './types';

/**
 * Sahifa ma'lumoti. Backendda modul yo'q — `queryFn` namunaning nusxasini qaytaradi (amallar
 * lokal holatda). API paydo bo'lganda faqat shu `queryFn` almashadi.
 */
export function useDeliveryDemo() {
  return useQuery<DeliveryDemo>({
    queryKey: deliveryKeys.demo,
    queryFn: () => Promise.resolve(structuredClone(DELIVERY_DEMO)),
    staleTime: Infinity,
  });
}

/**
 * Namuna ustidagi amal (yetkazish/ish qo'shish, pul qabul qilish, tasdiqlash): faqat keshda,
 * serverga yozilmaydi. Kesh ichki sahifalar (Yetkazishlar ↔ Usta ishlari) orasida umumiy.
 */
export function useDeliveryUpdate() {
  const qc = useQueryClient();
  return (fn: (d: DeliveryDemo) => DeliveryDemo) =>
    qc.setQueryData<DeliveryDemo>(deliveryKeys.demo, (prev) => (prev ? fn(prev) : prev));
}
