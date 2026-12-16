import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga qo'yiladigan qatorlar (Ulovchi ulaydi).
 * Maketdagi «To'lovlar». `nav` ni Ulovchi maket menyusiga qarab to'g'rilaydi.
 */
export const paymentsRoutes: RouteObject[] = [
  {
    path: 'payments',
    ...page(() => import('@/features/payments/pages/PaymentsPage'), {
      title: 'payments:title',
      permission: 'orders.create',
      nav: { group: 'sales', order: 50, icon: 'payments', label: 'nav:payments' },
      namespaces: ['payments'],
    }),
  },
];
