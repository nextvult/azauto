import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga qo'yiladigan qatorlar (Ulovchi ulaydi).
 * Maketdagi «Pochta hisoblash». `nav` ni Ulovchi maket menyusiga qarab to'g'rilaydi.
 */
export const postCalcRoutes: RouteObject[] = [
  {
    path: 'post',
    ...page(() => import('@/features/postCalc/pages/PostCalcPage'), {
      title: 'postCalc:title',
      segments: ['RETAIL'],
      nav: { group: 'sales', order: 70, icon: 'postCalc', label: 'nav:postCalc' },
      namespaces: ['postCalc'],
    }),
  },
];
