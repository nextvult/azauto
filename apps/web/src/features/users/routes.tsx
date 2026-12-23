import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` ga (yoki «Sozlamalar» layouti bolalariga) qo'yiladigan qator
 * (F.8.1). Menyu punkti yo'q: bo'lim Sozlamalar sahifasidan ochiladi.
 */
export const usersRoutes: RouteObject[] = [
  {
    path: 'settings/users',
    ...page(() => import('@/features/users/pages/UsersPage'), {
      title: 'users:title',
      permission: 'users.manage',
    }),
  },
];
