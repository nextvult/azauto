import type { RouteObject } from 'react-router';
import { page, SETTINGS_ANY_OF } from '@/app/router';

/**
 * Sozlamalar marshrutlari (F.8.1). `router.tsx` dagi `featureRoutes` ga:
 *
 *   ...settingsRoutes,
 *
 * yoki boshqa feature'larning sozlama sahifalari bilan birga (xodimlar, audit, F2 dagi voronka,
 * taqsimlash, lid manbalari, mijoz maydonlari) — ular SHU layout ichida `<Outlet/>` bo'ladi:
 *
 *   settingsLayoutRoute([
 *     ...settingsChildRoutes,
 *     { path: 'users', ...page(() => import('@/features/users/pages/UsersPage'),
 *         { title: '…', permission: 'users.manage' }) },
 *     { path: 'audit', ...page(() => import('@/features/audit/pages/AuditPage'),
 *         { title: '…', permission: 'audit.read' }) },
 *   ]),
 *
 * Bola yo'li NISBIY (`'users'`, `'/settings/users'` emas). Har bola o'z `handle.permission` ini
 * beradi (layout'da ruxsat yo'q — Shell'dagi `RouteGuards` zanjirdagi hamma `handle` ni tekshiradi).
 * Bo'lim ro'yxatida ko'rinishi uchun `features/settings/sections.ts` ga ham qator qo'shiladi
 * (`users` va `audit` qatorlari allaqachon bor).
 */

export const settingsChildRoutes: RouteObject[] = [
  {
    index: true,
    ...page(() => import('./pages/SettingsIndexPage'), {
      title: 'nav:settings',
      anyOf: SETTINGS_ANY_OF,
      nav: { group: 'manage', order: 120, icon: 'settings' },
      prefetch: (qc) =>
        import('@/features/settings/queries').then((m) => m.prefetchSettingsHome(qc)),
    }),
  },
  {
    path: 'company',
    ...page(() => import('./pages/CompanySettingsPage'), {
      title: 'settings:sections.company.title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'security',
    ...page(() => import('./pages/SecuritySettingsPage'), {
      title: 'settings:sections.security.title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'lists',
    ...page(() => import('./pages/ListsSettingsPage'), {
      title: 'settings:sections.lists.title',
      permission: 'settings.manage',
    }),
  },
];

/** `/settings` layout marshruti (sarlavha, orqaga, ichki navigatsiya) va uning bolalari. */
export function settingsLayoutRoute(children: RouteObject[]): RouteObject {
  return {
    path: 'settings',
    ...page(() => import('./components/SettingsLayout')),
    children,
  };
}

export const settingsRoutes: RouteObject[] = [settingsLayoutRoute(settingsChildRoutes)];
