import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (asosiy sessiya ulaydi).
 * Menyu punkti yo'q: sahifalar «Sozlamalar» layouti ichidagi bo'limlar ro'yxatidan ochiladi (F.8.1).
 */
export const pipelineRoutes: RouteObject[] = [
  {
    path: 'settings/pipeline',
    ...page(() => import('@/features/pipeline/pages/PipelineSettingsPage'), {
      title: 'pipeline:title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'settings/distribution',
    ...page(() => import('@/features/pipeline/pages/DistributionPage'), {
      title: 'pipeline:distribution.title',
      permission: 'settings.manage',
    }),
  },
];
