import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga qo'yiladigan qatorlar (Ulovchi ulaydi).
 * Maketdagi «Ish stoli» (`#/ish-stoli`). `nav` ni Ulovchi maket menyusiga qarab to'g'rilaydi.
 */
export const dashboardRoutes: RouteObject[] = [
  {
    path: 'dashboard',
    ...page(() => import('@/features/dashboard/pages/DashboardPage'), {
      title: 'dashboard:title',
      nav: { group: 'main', order: 10, icon: 'dashboard', label: 'nav:dashboard' },
    }),
  },
  // Ichki sahifalar (menyuda yo'q; `/dashboard` prefiksi bilan menyuda Ish stoli faol).
  {
    path: 'dashboard/team',
    ...page(() => import('@/features/dashboard/pages/DashboardTeamPage'), {
      title: 'dashboard:pages.team',
    }),
  },
  {
    path: 'dashboard/stats',
    ...page(() => import('@/features/dashboard/pages/DashboardStatsPage'), {
      title: 'dashboard:pages.stats',
    }),
  },
];
