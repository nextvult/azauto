import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * Xodimlar (maket 16, `#/xodimlar`). Ro'yxat — `GET /users` (ruxsat `users.read`).
 * Ichki sahifa `/staff/schedule` — menyuda yo'q, ota punkt `/staff` (sahifa tablari bilan).
 */
export const staffRoutes: RouteObject[] = [
  {
    path: 'staff',
    ...page(() => import('@/features/staff/pages/StaffPage'), {
      title: 'staff:title',
      permission: 'users.read',
      nav: { group: 'manage', order: 100, icon: 'users', label: 'nav:staff' },
    }),
  },
  {
    path: 'staff/schedule',
    ...page(() => import('@/features/staff/pages/StaffSchedulePage'), {
      title: 'staff:tabs.schedule',
      permission: 'users.read',
    }),
  },
];
