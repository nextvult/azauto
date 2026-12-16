import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * Analitika (maket `#/analitika`, 18). Backendda analitika moduli hali yo'q — sahifalar namuna
 * ma'lumot (`demo.ts`) bilan ishlaydi. Ichki sahifalar menyuda yo'q (ota — `/analytics`); filtr
 * URL query'da. Ulash — Ulovchi agent (`ULASH.md`).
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
  {
    path: 'analytics/sales',
    ...page(() => import('@/features/analytics/pages/AnalyticsSalesPage'), {
      title: 'analytics:pages.sales',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'analytics/funnel',
    ...page(() => import('@/features/analytics/pages/AnalyticsFunnelPage'), {
      title: 'analytics:pages.funnel',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'analytics/staff',
    ...page(() => import('@/features/analytics/pages/AnalyticsStaffPage'), {
      title: 'analytics:pages.staff',
      permission: 'analytics.read',
    }),
  },
];
