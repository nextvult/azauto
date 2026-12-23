import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (asosiy sessiya ulaydi).
 * Menyu punkti yo'q: sahifa «Sozlamalar» bo'limlari ro'yxatidan ochiladi (F.8.1, `settingsSections.ts`).
 */
export const customFieldsRoutes: RouteObject[] = [
  {
    path: 'settings/custom-fields',
    ...page(() => import('@/features/customFields/pages/CustomFieldsPage'), {
      title: 'customFields:title',
      permission: 'settings.manage',
    }),
  },
];
