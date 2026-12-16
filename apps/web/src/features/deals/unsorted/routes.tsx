import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (asosiy sessiya ulaydi).
 * F.8.1: `/deals/unsorted` — kirgan xodim; menyu «Savdo» guruhida «Savdo» (30) dan keyin (35).
 * Menyu sanog'i: `badgeKey: 'dealsUnsorted'` (qiymat — `unsortedCount.ts`, app qatlami ulaydi). `leads.unsortedEnabled = false` bo'lsa punktni yashirish
 * hozircha mumkin emas (sozlama public emas, BACKENDGA-SOROVLAR); sahifa bo'sh ko'rinadi.
 */
export const unsortedRoutes: RouteObject[] = [
  {
    path: 'deals/unsorted',
    ...page(() => import('@/features/deals/unsorted/pages/UnsortedPage'), {
      title: 'nav:unsorted',
      namespaces: ['dealsUnsorted'],
      nav: { group: 'sales', order: 35, icon: 'unsorted', badgeKey: 'dealsUnsorted' },
    }),
  },
];
