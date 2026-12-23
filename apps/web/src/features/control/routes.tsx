import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * Nazorat (maket `#/nazorat`, 19). Ichki sahifalar menyuda yo'q (ota — `/analytics`,
 * `NAV_PARENTS`); filtr URL query'da. Ulash — Ulovchi agent (`ULASH.md`).
 */
export const controlRoutes: RouteObject[] = [
  {
    path: 'control',
    ...page(() => import('@/features/control/pages/ControlPage'), {
      title: 'control:title',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'control/staff',
    ...page(() => import('@/features/control/pages/ControlStaffPage'), {
      title: 'control:pages.staff',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'control/alerts',
    ...page(() => import('@/features/control/pages/ControlAlertsPage'), {
      title: 'control:pages.alerts',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'control/interventions',
    ...page(() => import('@/features/control/pages/ControlInterventionsPage'), {
      title: 'control:pages.log',
      permission: ['analytics.read', 'interventions.read'],
    }),
  },
  {
    path: 'control/coach',
    ...page(() => import('@/features/control/pages/ControlCoachPage'), {
      title: 'control:pages.coach',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'control/system',
    ...page(() => import('@/features/control/pages/ControlSystemPage'), {
      title: 'control:pages.system',
      permission: 'analytics.read',
    }),
  },
];
