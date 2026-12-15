import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `/f/:slug` (F.8.1, F.8.4): login talab qilinmaydi, Shell'siz. `router.tsx` da `featureRoutes`
 * ga EMAS, `routes[0].children` ga — `RequireAnonymous`/`RequireAuth` elementlari bilan yonma-yon va
 * `StatusLayout` (`*`) dan OLDIN qo'yiladi (kirgan xodim ham, kirmagan mijoz ham ochadi; menyu
 * punkti yo'q). Ruxsat va segment yo'q.
 */
export const publicFormRoutes: RouteObject[] = [
  {
    path: 'f/:slug',
    ...page(() => import('@/features/publicForm/PublicFormPage')),
  },
];
