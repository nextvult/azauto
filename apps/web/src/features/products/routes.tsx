import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga qo'yiladigan qatorlar (Ulovchi ulaydi).
 * Maketdagi «Tovar bazasi» (`#/tovarlar`, 10). Maket menyusida alohida punkt YO'Q: sahifaga
 * «Katalog» sahifasidagi tab orqali o'tiladi (maketda `data-menyu="katalog"`), shuning uchun `nav` yo'q.
 * Backend moduli hali yo'q — namuna ma'lumot (`demo.ts`).
 */
export const productsRoutes: RouteObject[] = [
  {
    path: 'products',
    ...page(() => import('@/features/products/pages/ProductsPage'), {
      title: 'products:title',
    }),
  },
];
