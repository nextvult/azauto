import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qator (asosiy sessiya ulaydi).
 * Menyu punkti yo'q: kirish yuqori paneldagi qo'ng'iroqdan (`TopBar.slots.notifications`, F.12.6).
 * Ruxsat — kirgan har xodim (3.21).
 */
export const notificationsRoutes: RouteObject[] = [
  {
    path: 'notifications',
    ...page(() => import('@/features/notifications/pages/NotificationsPage'), {
      title: 'notifications:title',
      prefetch: (qc) =>
        import('@/features/notifications/queries').then((m) => m.prefetchNotifications(qc)),
    }),
  },
];
