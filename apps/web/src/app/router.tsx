import type { Permission } from '@azauto/shared';
import { useMemo } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { checkAccess, type AccessContext } from '@/app/guards/access';
import { RequireAnonymous, RequireAuth } from '@/app/guards/RequireAuth';
import { StatusLayout } from '@/app/guards/StatusLayout';
import { AuthLayout } from '@/app/layout/AuthLayout';
import { Shell } from '@/app/layout/Shell';
import { BootScreen } from '@/app/pages/BootScreen';
import { ForbiddenPage } from '@/app/pages/ForbiddenPage';
import { NotFoundPage } from '@/app/pages/NotFoundPage';
import { RouteErrorBoundary } from '@/app/pages/RouteErrorBoundary';
import { page, type NavGroup, type RouteHandle } from '@/app/routePage';
import { useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { useIsMobile } from '@/lib/useIsMobile';

// F.7.3 / F.8 / F.16.11–12: marshrutlar jadvali. Menyu ham SHU jadvaldan (`handle.nav`) olinadi:
// modul ulanmagan bo'lsa marshruti yo'q, demak menyu punkti ham yo'q.

// `page()` va `RouteHandle` — `routePage.tsx` da (feature `routes.tsx` lari ham shu nomlar bilan
// `@/app/router` dan olishi mumkin: aylanma import yo'q, chunki bu fayl feature'larni faqat lazy
// `import()` bilan yuklaydi).
export { page };
export type { NavGroup, RouteHandle };

/** Bosh sahifa (F.16.11): 7-modulgacha Savdo; 7-modul ulangach `/` Ish stoliga o'zgaradi. */
export const HOME_PATH = '/deals';

// ─────────────────────────────────────────────────────────────────────────────
// FEATURE MARSHRUTLARI (F1–F6 va keyingilar). Shell ichida, kirgan xodim uchun.
// Har feature `features/<nom>/routes.tsx` da o'z qatorlarini beradi (o'sha yerdagi testlar uchun);
// bu yerga ular QO'LDA ko'chiriladi, sahifa faqat lazy `import()` bilan (F.3.1: `app` `features` ni
// statik import qilmaydi). Moslik `routes.consistency.test.ts` da tekshiriladi — farq bo'lsa test
// yiqiladi. Namuna:
//   { path: 'clients', ...page(() => import('@/features/clients/pages/ClientsPage'),
//       { title: 'nav:clients', nav: { group: 'sales', order: 90, icon: 'clients' } }) },
//   { path: 'clients/:id', ...page(() => import('@/features/clients/pages/ClientPage'),
//       { title: 'nav:clients', listPath: '/clients' }) },
// Sozlama bo'limi esa `settingsChildren` ga NISBIY yo'l bilan (`'users'`, `/settings/users` emas).
//
// `nav.order` (manba 3.1, № × 10) va guruh:
//   main:   10 Ish stoli (7-modul), 20 Suhbatlar (2)
//   sales:  30 Savdo, 35 Yangi kelganlar, 40 Pochta hisoblash (faqat RETAIL), 50 Katalog,
//           60 To'lovlar, 70 Kuryer va usta, 80 Vazifalar, 90 Mijozlar
//   manage: 100 Xodimlar / Mening oyligim (`personal: true`), 110 Analitika, 120 Sozlamalar
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `/settings` layouti ichidagi bo'limlar (F.8.1). Har bola o'z `handle.permission` ini beradi
 * (layout'da ruxsat yo'q — `RouteGuards` zanjirdagi hamma `handle` ni tekshiradi). Bo'lim
 * ro'yxatida ko'rinishi uchun `features/settings/sections.ts` ga ham qator qo'shiladi.
 * Sahifa sarlavhasi faqat TopBar'da (`handle.title` → `<h1>`); sahifa va layout uni takrorlamaydi.
 */
export const SETTINGS_ANY_OF: Permission[] = [
  'settings.manage',
  'users.manage',
  'audit.read',
  'interventions.read',
  'templates.manage',
];

const settingsChildren: RouteObject[] = [
  // features/settings
  {
    index: true,
    // Menyu punkti va ro'yxat sahifasi — kamida bitta bo'limga ruxsat bo'lsa (bo'limlar
    // ruxsatlari birlashmasi; `routes.consistency.test.ts` `SETTINGS_SECTIONS` bilan solishtiradi).
    ...page(() => import('@/features/settings/pages/SettingsIndexPage'), {
      title: 'nav:settings',
      anyOf: SETTINGS_ANY_OF,
      nav: { group: 'manage', order: 120, icon: 'settings' },
    }),
  },
  {
    path: 'company',
    ...page(() => import('@/features/settings/pages/CompanySettingsPage'), {
      title: 'settings:sections.company.title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'security',
    ...page(() => import('@/features/settings/pages/SecuritySettingsPage'), {
      title: 'settings:sections.security.title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'lists',
    ...page(() => import('@/features/settings/pages/ListsSettingsPage'), {
      title: 'settings:sections.lists.title',
      permission: 'settings.manage',
    }),
  },
  // features/users
  {
    path: 'users',
    ...page(() => import('@/features/users/pages/UsersPage'), {
      title: 'users:title',
      permission: 'users.manage',
    }),
  },
  // features/audit
  {
    path: 'audit',
    ...page(() => import('@/features/audit/pages/AuditPage'), {
      title: 'audit:title',
      permission: 'audit.read',
    }),
  },
  {
    path: 'interventions',
    ...page(() => import('@/features/audit/pages/InterventionsPage'), {
      title: 'interventions:title',
      permission: 'interventions.read',
    }),
  },
  // features/pipeline
  {
    path: 'pipeline',
    ...page(() => import('@/features/pipeline/pages/PipelineSettingsPage'), {
      title: 'pipeline:title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'distribution',
    ...page(() => import('@/features/pipeline/pages/DistributionPage'), {
      title: 'pipeline:distribution.title',
      permission: 'settings.manage',
    }),
  },
  // features/leadSources
  {
    path: 'lead-sources',
    ...page(() => import('@/features/leadSources/pages/LeadSourcesPage'), {
      title: 'leadSources:title',
      permission: 'settings.manage',
    }),
  },
  // features/customFields
  {
    path: 'custom-fields',
    ...page(() => import('@/features/customFields/pages/CustomFieldsPage'), {
      title: 'customFields:title',
      permission: 'settings.manage',
    }),
  },
  // features/conversations: tayyor javoblar
  {
    path: 'templates',
    ...page(() => import('@/features/conversations/quickReplies/QuickRepliesPage'), {
      title: 'conversations:quickReplies.title',
      permission: 'templates.manage',
    }),
  },
];

const featureRoutes: RouteObject[] = [
  // features/conversations (manba 3.1 №2)
  {
    path: 'inbox',
    ...page(() => import('@/features/conversations/list/ConversationsPage'), {
      title: 'nav:inbox',
      nav: { group: 'main', order: 20, icon: 'inbox', badgeKey: 'conversationsUnread' },
    }),
    children: [
      {
        index: true,
        ...page(() => import('@/features/conversations/list/NoChatSelected'), {
          title: 'nav:inbox',
        }),
      },
      {
        path: ':id',
        ...page(() => import('@/features/conversations/chat/ChatPane'), {
          title: 'nav:inbox',
          listPath: '/inbox',
        }),
      },
    ],
  },
  // features/deals/board
  {
    path: 'deals',
    ...page(() => import('@/features/deals/board/BoardPage'), {
      title: 'nav:deals',
      namespaces: ['deals', 'dealsUnsorted'],
      nav: { group: 'sales', order: 30, icon: 'deals' },
    }),
  },
  // features/deals/unsorted
  {
    path: 'deals/unsorted',
    ...page(() => import('@/features/deals/unsorted/pages/UnsortedPage'), {
      title: 'nav:unsorted',
      namespaces: ['dealsUnsorted'],
      nav: { group: 'sales', order: 35, icon: 'unsorted', badgeKey: 'dealsUnsorted' },
    }),
  },
  // features/tasks
  {
    path: 'tasks',
    ...page(() => import('@/features/tasks/pages/TasksPage'), {
      title: 'nav:tasks',
      nav: { group: 'sales', order: 80, icon: 'tasks', badgeKey: 'tasksOverdue' },
    }),
  },
  // features/clients (`clients/trash` statik yo'l `clients/:id` dan ustun)
  {
    path: 'clients',
    ...page(() => import('@/features/clients/list/ClientsPage'), {
      title: 'nav:clients',
      nav: { group: 'sales', order: 90, icon: 'clients' },
      namespaces: ['clients'],
    }),
  },
  {
    path: 'clients/trash',
    ...page(() => import('@/features/clients/trash/TrashPage'), {
      title: 'clients:trash.title',
      permission: 'clients.trash',
    }),
  },
  {
    path: 'clients/:id',
    ...page(() => import('@/features/clients/card/ClientCardPage'), {
      title: 'nav:clients',
      listPath: '/clients',
      namespaces: ['clients', 'clientCard'],
    }),
  },
  // features/notifications (menyu punkti yo'q: TopBar qo'ng'irog'i → «Hammasi»)
  {
    path: 'notifications',
    ...page(() => import('@/features/notifications/pages/NotificationsPage'), {
      title: 'notifications:title',
    }),
  },
  // features/settings: layout (orqaga, ichki navigatsiya) va bo'limlar.
  {
    path: 'settings',
    ...page(() => import('@/features/settings/components/SettingsLayout')),
    children: settingsChildren,
  },
];

// /403 va * kichik sahifalar: guard'lar ularni URL o'zgartirmasdan ham chizadi, shuning uchun
// asosiy bundle'da (lazy emas).
export const routes: RouteObject[] = [
  {
    id: 'root',
    errorElement: <RouteErrorBoundary />,
    // Birinchi sahifa chunk'i yuklanguncha (lazy marshrut) — boot ekrani bilan bir xil ko'rsatkich.
    hydrateFallbackElement: <BootScreen />,
    children: [
      {
        element: (
          <RequireAnonymous>
            <AuthLayout />
          </RequireAnonymous>
        ),
        children: [
          // features/auth
          {
            path: 'login',
            ...page(() => import('@/features/auth/pages/LoginPage'), {
              title: 'auth:login.title',
              namespaces: ['account'],
            }),
          },
        ],
      },
      {
        element: (
          <RequireAuth>
            <Shell />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <Navigate to={HOME_PATH} replace /> },
          ...featureRoutes,
          {
            path: '403',
            Component: ForbiddenPage,
            handle: { title: 'shell:forbidden.title' } satisfies RouteHandle,
            errorElement: <RouteErrorBoundary />,
          },
        ],
      },
      // features/publicForm — ochiq forma (F.8.4): login shart emas, Shell'siz; kirgan xodim ham,
      // kirmagan mijoz ham ochadi. `*` dan oldin.
      {
        path: 'f/:slug',
        ...page(() => import('@/features/publicForm/PublicFormPage')),
      },
      // F.8.1 `*` — ruxsat talab qilinmaydi: kirgan xodimga Shell ichida, kirmaganga AuthLayout'da.
      {
        element: <StatusLayout />,
        children: [
          {
            path: '*',
            Component: NotFoundPage,
            handle: { title: 'shell:notFound.title' } satisfies RouteHandle,
            errorElement: <RouteErrorBoundary />,
          },
        ],
      },
    ],
  },
];

export type AppRouter = ReturnType<typeof createBrowserRouter>;

export function createAppRouter(): AppRouter {
  return createBrowserRouter(routes);
}

let appRouter: AppRouter | null = null;

/** Ilova bo'yicha bitta brauzer router'i (lazy: testlarda yaratilmaydi, ular memory router ishlatadi). */
export function getAppRouter(): AppRouter {
  appRouter ??= createAppRouter();
  return appRouter;
}

export type NavItem = { path: string; handle: RouteHandle };

function joinPath(base: string, path: string | undefined): string {
  if (!path) return base;
  if (path.startsWith('/')) return path;
  return `${base.replace(/\/$/, '')}/${path}`;
}

function collectNav(list: readonly RouteObject[], base: string, out: NavItem[]): void {
  for (const r of list) {
    const full = joinPath(base, r.path);
    const handle = r.handle as RouteHandle | undefined;
    if (handle?.nav) out.push({ path: full, handle });
    if (r.children) collectNav(r.children, full, out);
  }
}

let navCache: NavItem[] | null = null;

/** Menyu punktlari jadvaldan (F.7.3, F.16.12), `nav.order` bo'yicha tartiblangan. Filtrsiz. */
export function getNavItems(): NavItem[] {
  if (!navCache) {
    const out: NavItem[] = [];
    collectNav(routes, '/', out);
    navCache = out.sort((a, b) => (a.handle.nav?.order ?? 0) - (b.handle.nav?.order ?? 0));
  }
  return navCache;
}

/** Menyu filtri — guard'lar bilan bir xil `checkAccess` (F.7.3): ko'ringan punkt ochiladi. */
export function filterNavItems(items: readonly NavItem[], ctx: AccessContext): NavItem[] {
  return items.filter((i) => checkAccess(i.handle, ctx) === 'ok');
}

/** Joriy xodimga ko'rinadigan punktlar: ruxsat, segment va telefonda `desktopOnly`. */
export function useNavItems(): NavItem[] {
  const permissions = useAuthStore((s) => s.permissions);
  const segment = useSegment();
  const isMobile = useIsMobile();
  return useMemo(
    () => filterNavItems(getNavItems(), { permissions, segment, isMobile }),
    [permissions, segment, isMobile],
  );
}
