import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (asosiy sessiya ulaydi).
 * Menyu punkti yo'q: sahifa «Sozlamalar» layouti ichidagi bo'limlar ro'yxatidan ochiladi (F.8.1).
 */
export const auditRoutes: RouteObject[] = [
  {
    path: 'settings/audit',
    ...page(() => import('@/features/audit/pages/AuditPage'), {
      title: 'audit:title',
      permission: 'audit.read',
    }),
  },
];
