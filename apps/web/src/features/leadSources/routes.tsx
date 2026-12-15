import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (asosiy sessiya ulaydi).
 * Menyu punkti yo'q: sahifa «Sozlamalar» bo'limlari ro'yxatidan ochiladi (F.8.1, `settingsSections.ts`).
 */
export const leadSourcesRoutes: RouteObject[] = [
  {
    path: 'settings/lead-sources',
    ...page(() => import('@/features/leadSources/pages/LeadSourcesPage'), {
      title: 'leadSources:title',
      permission: 'settings.manage',
    }),
  },
];
