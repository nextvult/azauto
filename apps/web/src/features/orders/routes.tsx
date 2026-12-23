import type { RouteObject } from 'react-router';
import { page } from '@/app/routePage';

/**
 * Buyurtmalar (maket 06, 07).
 * Ulovchi `nav` ni maket menyusiga qarab to'g'rilaydi.
 */
export const ordersRoutes: RouteObject[] = [
  {
    path: 'orders',
    ...page(() => import('@/features/orders/pages/OrdersPage'), {
      title: 'orders:title',
      permission: 'orders.create',
      nav: { group: 'sales', order: 40, icon: 'orders', label: 'nav:orders' },
      namespaces: ['orders'],
    }),
  },
  {
    path: 'orders/new',
    ...page(() => import('@/features/orders/pages/NewOrderPage'), {
      title: 'orders:newTitle',
      permission: 'orders.create',
      listPath: '/orders',
      namespaces: ['orders'],
    }),
  },
];
