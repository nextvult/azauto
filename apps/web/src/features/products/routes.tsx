import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga qo'yiladigan qatorlar (Ulovchi ulaydi).
 * Maketdagi «Tovar bazasi» (`#/tovarlar`, 10). Maketda bu «Katalog» sahifasining tabi edi; Katalog
 * foydalanuvchi qarori bilan olib tashlangach (2026-12-16) — o'zi menyu punkti (Savdo, 60).
 * Backend moduli hali yo'q — namuna ma'lumot (`demo.ts`).
 */
export const productsRoutes: RouteObject[] = [
  {
    path: 'products',
    ...page(() => import('@/features/products/pages/ProductsPage'), {
      title: 'products:title',
      nav: { group: 'sales', order: 60, icon: 'products', label: 'nav:products' },
    }),
  },
];
