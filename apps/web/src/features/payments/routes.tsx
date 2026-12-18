import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga qo'yiladigan qatorlar (Ulovchi ulaydi).
 * «To'lovlar» (cheklar, tz/06 4.11): ruxsat `receipts.manage` (4.20).
 */
export const paymentsRoutes: RouteObject[] = [
  {
    path: 'payments',
    ...page(() => import('@/features/payments/pages/PaymentsPage'), {
      title: 'payments:title',
      permission: 'receipts.manage',
      nav: { group: 'sales', order: 50, icon: 'payments', label: 'nav:payments' },
      namespaces: ['payments'],
    }),
  },
];
