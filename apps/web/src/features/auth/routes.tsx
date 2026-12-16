import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * F1 «Kirish» marshrutlari. `featureRoutes` ga EMAS: `/login` Shell'dan tashqarida,
 * `router.tsx` dagi `<RequireAnonymous><AuthLayout/></RequireAnonymous>` ning `children` ida turadi
 * (u yerda shu qator aynan ko'chirilgan; moslik `routes.consistency.test.ts` da).
 * «Mening akkauntim» marshrut emas — oyna (Shell `UserMenu` → `onOpenAccount`).
 */
export const authRoutes: RouteObject[] = [
  {
    path: 'login',
    ...page(() => import('@/features/auth/pages/LoginPage'), {
      title: 'auth:login.title',
      namespaces: ['account'],
    }),
  },
];
