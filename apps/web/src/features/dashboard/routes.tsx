import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` ga aynan ko'chiriladigan qator. Ish stoli — bosh sahifa `/` (tz/12 F.8.2, F.16.11;
 * tz/09 7.5): rolga qarab bloklar, adminga jamoa jadvali va tizim holati kartochkasi.
 */
export const dashboardRoutes: RouteObject[] = [
  {
    index: true,
    ...page(() => import('@/features/dashboard/pages/DashboardPage'), {
      title: 'dashboard:title',
      permission: 'dashboard.read',
      namespaces: ['monitor'],
      nav: { group: 'main', order: 10, icon: 'dashboard', label: 'nav:dashboard' },
    }),
  },
];
