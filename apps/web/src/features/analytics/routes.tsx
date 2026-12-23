import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` ga aynan ko'chiriladigan qator. Analitika — bitta sahifa
 * (manba 05: 8, tz/09 7.3, tz/12 F.8.2): filtrlar, 4 ko'rsatkich, maslahat va bo'limlar.
 */
export const analyticsRoutes: RouteObject[] = [
  {
    path: 'analytics',
    ...page(() => import('@/features/analytics/pages/AnalyticsPage'), {
      title: 'analytics:title',
      permission: 'analytics.read',
      nav: { group: 'manage', order: 110, icon: 'analytics', label: 'nav:analytics' },
    }),
  },
];
