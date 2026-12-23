// F.5.2: «Yangi kelganlar» navbati key'lari. Ro'yxat key'i umumiy `dealKeys.unsorted` (../keys);
// bu yerda faqat navbatga xos qo'shimcha (tayinlash oynasidagi xodimlar ro'yxati).

/**
 * Tayinlash oynasi uchun xodimlar (`GET /users`). Segmentga bog'liq emas: kim mas'ul bo'la
 * olishini (`roleCanOwn`) server `POST /clients/assign` da tekshiradi (`CLIENT_OWNER_INVALID`).
 */
export const unsortedStaffKeys = {
  all: ['deals', 'unsorted-staff'] as const,
};
