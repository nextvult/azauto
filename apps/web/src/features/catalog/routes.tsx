import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga qo'yiladigan qatorlar (Ulovchi ulaydi).
 * Maketdagi «Katalog (FMSI)» (`#/katalog`, 09): menyuda «Savdo» guruhi, «To'lovlar» dan keyin.
 * Backend moduli hali yo'q — namuna ma'lumot (`demo.ts`).
 */
export const catalogRoutes: RouteObject[] = [
  {
    path: 'catalog',
    ...page(() => import('@/features/catalog/pages/CatalogPage'), {
      title: 'catalog:title',
      nav: { group: 'sales', order: 60, icon: 'catalog', label: 'nav:catalog' },
    }),
  },
  {
    // Ichki sahifa (ota — `/catalog`): tanlangan kolodka tafsiloti (avval natijalar yonidagi panel).
    path: 'catalog/item/:itemId',
    ...page(() => import('@/features/catalog/pages/CatalogItemPage'), {
      title: 'catalog:detailPage.title',
    }),
  },
];
