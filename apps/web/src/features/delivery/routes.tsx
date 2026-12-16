import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga qo'yiladigan qatorlar (Ulovchi ulaydi).
 * Maketdagi «Kuryer va usta». Ichki sahifa `/delivery/works` — menyuda yo'q, ota punkt `/delivery`.
 */
export const deliveryRoutes: RouteObject[] = [
  {
    path: 'delivery',
    ...page(() => import('@/features/delivery/pages/DeliveryPage'), {
      title: 'delivery:title',
      permission: 'orders.deliver',
      nav: { group: 'sales', order: 75, icon: 'delivery', label: 'nav:delivery' },
      namespaces: ['delivery'],
    }),
  },
  {
    path: 'delivery/works',
    ...page(() => import('@/features/delivery/pages/DeliveryWorksPage'), {
      title: 'delivery:tabs.works',
      permission: 'orders.deliver',
      namespaces: ['delivery'],
    }),
  },
];
