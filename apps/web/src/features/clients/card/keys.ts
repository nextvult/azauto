import type { Segment } from '@azauto/shared';
import { cleanParams } from '@/api/keys';

// F.5.2: mijoz kartasiga xos key'lar. Karta, tarix, shikoyat va so'rovlar `clientKeys` da
// (`../keys`, F4-Royxat); bu yerda faqat karta ishlatadigan qo'shimcha ro'yxatlar.
export const clientCardKeys = {
  /** `GET /vehicles/models?q=` — mashina modeli takliflari (katalog segmentdan mustaqil, 1.4.4). */
  vehicleModels: (q: string) => ['clients', 'card', 'vehicle-models', cleanParams({ q })] as const,
  /** Tarixdagi `actorId` → xodim ismi (`GET /users`, `users.read|readBasic`). */
  staff: ['clients', 'card', 'staff'] as const,
  /**
   * Murojaat amallaridan keyin doska/navbat keshini bekor qilish uchun prefiks. `features/deals`
   * dagi `dealKeys.all(s)` bilan bir xil shakl (feature'lar bir-birini import qilmaydi, F.3.1).
   */
  dealsAll: (s: Segment) => ['deals', s] as const,
};
