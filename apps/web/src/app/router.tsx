import type { Permission, Segment } from '@azauto/shared';
import { type ComponentType, useMemo } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { checkAccess, type AccessContext } from '@/app/guards/access';
import { RequireAnonymous, RequireAuth } from '@/app/guards/RequireAuth';
import { StatusLayout } from '@/app/guards/StatusLayout';
import { AuthLayout } from '@/app/layout/AuthLayout';
import { Shell } from '@/app/layout/Shell';
import { ForbiddenPage } from '@/app/pages/ForbiddenPage';
import { NotFoundPage } from '@/app/pages/NotFoundPage';
import { RouteErrorBoundary } from '@/app/pages/RouteErrorBoundary';
import { useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { useIsMobile } from '@/lib/useIsMobile';

// F.7.3 / F.8 / F.16.11–12: marshrutlar jadvali. Menyu ham SHU jadvaldan (`handle.nav`) olinadi:
// modul ulanmagan bo'lsa marshruti yo'q, demak menyu punkti ham yo'q.

export type NavGroup = 'main' | 'sales' | 'manage';

export type RouteHandle = {
  /** Sahifa nomi — i18n kaliti (`nav:deals`). TopBar sarlavhasi va breadcrumb shundan. */
  title?: string;
  /** Hammasi kerak (AND, 0.3.3). */
  permission?: Permission | Permission[];
  /** Kamida bittasi kerak (OR). `permission` bilan birga bo'lsa ikkalasi ham bajarilishi shart. */
  anyOf?: Permission[];
  /** Faqat shu segment(lar)da ochiladi (masalan Pochta hisoblash — faqat Dona). */
  segments?: Segment[];
  /**
   * Menyu punkti (manba 3.1). `order` — manba 3.1 jadvalidagi № × 10 (pastdagi ro'yxat).
   * `personal` — admin bo'lmaganlar uchun «Shaxsiy» guruhidagi punkt (Mening oyligim, F.12.6).
   * `badge` — sanoq belgisi hook'i (F.8.2: modul ulanganda; `null` — belgi yo'q).
   */
  nav?: {
    group: NavGroup;
    order: number;
    icon?: string;
    personal?: boolean;
    badge?: () => number | null;
  };
  /** Telefonda (≤ 680 px) menyuda yo'q, havola orqali ochilsa «faqat kompyuterda» (F.14.4). */
  desktopOnly?: boolean;
  /**
   * F.9.5.3: segment almashtirilganda `:id` li sahifa shu ro'yxat yo'liga qaytariladi
   * (masalan `/clients/:id` → `/clients`).
   */
  listPath?: string;
  /** Sahifa chunk'ini oldindan yuklash (menyu hover/focus, F.14.1). `page()` o'zi qo'yadi. */
  preload?: () => Promise<unknown>;
};

/** Bosh sahifa (F.16.11): 7-modulgacha Savdo; 7-modul ulangach `/` Ish stoliga o'zgaradi. */
export const HOME_PATH = '/deals';

type PageModule = { default: ComponentType };

/**
 * Lazy sahifa (F.14.1): chunk faqat kirilganda yuklanadi. `handle` statik qoladi (menyu va
 * guard'lar sahifa kodi yuklanmasdan ishlaydi). Har sahifada o'z `errorElement` i bor: xato
 * bo'lsa Shell (menyu, yuqori panel) joyida qoladi, faqat sahifa o'rnida xato ko'rinadi.
 */
export function page(
  load: () => Promise<PageModule>,
  handle: RouteHandle = {},
): Pick<RouteObject, 'lazy' | 'handle' | 'errorElement'> {
  return {
    // Funksiya shakli: obyekt shaklidagi `lazy` ni router yuklagach o'zgartiradi (`lazy.Component =
    // undefined`), statik jadval bir nechta router (testlar) orasida buzilmasin.
    lazy: async () => ({ Component: (await load()).default }),
    handle: { ...handle, preload: load } satisfies RouteHandle,
    errorElement: <RouteErrorBoundary />,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// FEATURE MARSHRUTLARI (F1–F6 va keyingilar). Shell ichida, kirgan xodim uchun.
// Har feature shu ro'yxatga O'Z QATORINI qo'shadi (parallel ishda birlashtirishni faqat
// asosiy sessiya qiladi, shuning uchun boshqa joy o'zgarmaydi). Namuna:
//   { path: 'clients', ...page(() => import('@/features/clients/pages/ClientsPage'),
//       { title: 'nav:clients', nav: { group: 'sales', order: 90, icon: 'clients' } }) },
//   { path: 'clients/:id', ...page(() => import('@/features/clients/pages/ClientPage'),
//       { title: 'nav:clients', listPath: '/clients' }) },
//   { path: 'settings/users', ...page(() => import('@/features/users/pages/UsersPage'),
//       { title: 'nav:settingsUsers', permission: 'users.manage' }) },
//
// `nav.order` (manba 3.1, № × 10) va guruh:
//   main:   10 Ish stoli (7-modul), 20 Suhbatlar (2)
//   sales:  30 Savdo, 35 Yangi kelganlar, 40 Pochta hisoblash (faqat RETAIL), 50 Katalog,
//           60 To'lovlar, 70 Kuryer va usta, 80 Vazifalar, 90 Mijozlar
//   manage: 100 Xodimlar / Mening oyligim (`personal: true`), 110 Analitika, 120 Sozlamalar
// ─────────────────────────────────────────────────────────────────────────────
const featureRoutes: RouteObject[] = [
  // F3: Savdo doskasi shu qatorni `@/features/deals/pages/BoardPage` bilan almashtiradi.
  {
    path: 'deals',
    ...page(() => import('@/app/pages/DealsPlaceholderPage'), {
      title: 'nav:deals',
      nav: { group: 'sales', order: 30, icon: 'deals' },
    }),
  },
];

// /403 va * kichik sahifalar: guard'lar ularni URL o'zgartirmasdan ham chizadi, shuning uchun
// asosiy bundle'da (lazy emas).
export const routes: RouteObject[] = [
  {
    id: 'root',
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        element: (
          <RequireAnonymous>
            <AuthLayout />
          </RequireAnonymous>
        ),
        children: [
          // F1: `@/features/auth/pages/LoginPage` bilan almashtiriladi.
          {
            path: 'login',
            ...page(() => import('@/app/pages/LoginPlaceholderPage'), {
              title: 'auth:login.title',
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
