import type { RouteObject } from 'react-router';
import { page } from '@/app/routePage';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (asosiy sessiya ulaydi).
 * (`router.tsx` da ulangan; moslik `routes.consistency.test.ts` da.)
 * `/deals/unsorted` qatorini F3-Navbat beradi (`features/deals/unsorted`).
 */
export const dealsRoutes: RouteObject[] = [
  {
    path: 'deals',
    ...page(() => import('@/features/deals/board/BoardPage'), {
      title: 'nav:deals',
      namespaces: ['deals', 'dealsUnsorted'],
      nav: { group: 'sales', order: 30, icon: 'deals', badgeKey: 'dealsUnsorted' },
      prefetch: (qc) =>
        import('@/features/deals/board/queries').then((m) => m.prefetchDealsBoard(qc)),
    }),
  },
];
