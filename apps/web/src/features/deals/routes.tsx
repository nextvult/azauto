import type { RouteObject } from 'react-router';
import { page } from '@/app/routePage';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (asosiy sessiya ulaydi).
 * `deals` qatori hozirgi `DealsPlaceholderPage` qatorining o'rnini bosadi (handle.nav o'sha).
 * `/deals/unsorted` qatorini F3-Navbat beradi (`features/deals/unsorted`).
 */
export const dealsRoutes: RouteObject[] = [
  {
    path: 'deals',
    ...page(() => import('@/features/deals/board/BoardPage'), {
      title: 'nav:deals',
      nav: { group: 'sales', order: 30, icon: 'deals' },
    }),
  },
];
