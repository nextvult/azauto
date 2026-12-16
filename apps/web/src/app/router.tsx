import type { Permission } from '@azauto/shared';
import { useMemo } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { checkAccess, type AccessContext } from '@/app/guards/access';
import { HomeRedirect, RequireAnonymous, RequireAuth } from '@/app/guards/RequireAuth';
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

/**
 * Bosh sahifa (F.16.11, maket): kirgandan keyin Ish stoli (ruxsat kaliti yo'q — har CRM xodimi
 * ochadi). Ruxsat yoki segment yo'l bermasa — `homePathFor`: menyudagi birinchi ochiq punkt.
 */
export const HOME_PATH = '/dashboard';

/**
 * Menyu faolligi va yo'l satri umumiy qoida bilan (prefiks): `/a/b…` (masalan `/dashboard/team`,
 * `/clients/:id/cars`) ochiq bo'lsa menyudagi `/a` faol (`NavLink`), yo'l «guruh › ota › sahifa»
 * (`TopBar` eng uzun mos menyu punktini oladi) — ichki marshrutlar ro'yxatga yozilmaydi.
 * Bu jadval faqat menyuda punkti yo'q va boshqa punkt PREFIKSI bo'lmagan ildiz sahifalar uchun
 * (maketda boshqa sahifaning tabi, `data-menyu`); ularning ichki yo'llari ham shu qoida bilan. Tovar bazasi — Katalog tabi, Oylik va
 * davomat — Xodimlar tabi, Xodim nazorati — Analitika tabi.
 */
export const NAV_PARENTS: Readonly<Record<string, string>> = {
  '/products': '/catalog',
  '/payroll': '/staff',
  '/control': '/analytics',
};

/**
 * Tab-sahifalardan qaysilarining `<h1>` i ota sahifa nomi EMAS, o'z ildiz sahifasining nomi (maket
 * `data-sarlavha`): Tovar bazasi → «Katalog», Oylik → «Xodimlar», lekin Nazorat → «Nazorat».
 */
export const NAV_PARENT_OWN_HEADING: ReadonlySet<string> = new Set(['/control']);

/** Yo'l `NAV_PARENTS` dagi sahifa (yoki uning ichki yo'li) bo'lsa — o'sha ildiz yo'l (`/control`). */
export function navParentRootOf(pathname: string): string | null {
  for (const path of Object.keys(NAV_PARENTS)) {
    if (pathname === path || pathname.startsWith(`${path}/`)) return path;
  }
  return null;
}

/** Yo'l `NAV_PARENTS` dagi sahifa (yoki uning ichki yo'li) bo'lsa — ota menyu punkti yo'li. */
export function navParentOf(pathname: string): string | null {
  const root = navParentRootOf(pathname);
  return root ? (NAV_PARENTS[root] ?? null) : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// FEATURE MARSHRUTLARI. Shell ichida, kirgan xodim uchun; menyu tartibida yozilgan.
// Har feature `features/<nom>/routes.tsx` da o'z qatorlarini beradi (o'sha yerdagi testlar uchun);
// bu yerga ular QO'LDA ko'chiriladi, sahifa faqat lazy `import()` bilan (F.3.1: `app` `features` ni
// statik import qilmaydi). Moslik `routes.consistency.test.ts` da tekshiriladi — farq bo'lsa test
// yiqiladi. Sozlama bo'limi `settingsChildren` ga NISBIY yo'l bilan (`'users'`, `/settings/users` emas).
//
// Menyu (maket `.menyu`, manba 3.1; `nav.order`):
//   main:   10 Ish stoli, 20 Suhbatlar, 80 Vazifalar, 90 Mijozlar
//   sales:  30 Savdo, 40 Buyurtmalar, 50 To'lovlar, 60 Katalog (FMSI), 70 Pochta hisoblash,
//           75 Kuryer va usta
//   manage: 100 Xodimlar, 105 Mening oyligim (faqat admin bo'lmaganlarga), 110 Analitika,
//           120 Sozlamalar
// Menyuda yo'q (maketda tab): Tovar bazasi, Oylik va davomat, Xodim nazorati — `NAV_PARENTS`.
//
// Ruxsatlar (manba 01 § 2.2 va 3.1; kalitlar `@azauto/shared` `PERMISSIONS`). Usta va kuryer
// CRM'ga kirmaydi (ruxsatlari bo'sh, backend kirishni rad etadi) — ular uchun marshrut yo'q.
//   hamma CRM roli (kalitsiz): Ish stoli (+ ichki), Suhbatlar, Savdo, Katalog (+ tafsilot), Tovar
//     bazasi, Vazifalar, Bajarilganlar, Mijozlar (+ karta), Bildirishnomalar
//   `orders.create` (admin, operator, optom): Buyurtmalar, Yangi buyurtma, To'lovlar, Kuryer va usta
//   `segments: ['RETAIL']`: Pochta hisoblash (optom menejerga yo'q; admin Optom rejimida — yo'q)
//   `orders.deliver` (admin): Usta ishlari (`/delivery/works`, manba 04 «faqat admin»)
//   `users.read` (admin): Xodimlar, Ish jadvali
//   `payroll.readAll` | `attendance.self`: Oylik (admin bo'lmaganni `/payroll/my` ga o'tkazadi),
//     Mening oyligim; `attendance.manage` (admin): Davomat; `payroll.readAll` (admin): Yopilgan oylar
//   `tasks.readAll` (admin): Vazifalar › Jamoa
//   `analytics.read` (admin): Analitika va Nazorat (+ ichki); Aralashuvlar — `+ interventions.read`
//   Sozlamalar: `SETTINGS_ANY_OF` (bo'limlar ruxsatlari birlashmasi; amalda admin)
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
      prefetch: (qc) =>
        import('@/features/settings/queries').then((m) => m.prefetchSettingsHome(qc)),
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
  // features/dashboard
  {
    path: 'dashboard',
    ...page(() => import('@/features/dashboard/pages/DashboardPage'), {
      title: 'dashboard:title',
      nav: { group: 'main', order: 10, icon: 'dashboard', label: 'nav:dashboard' },
    }),
  },
  {
    path: 'dashboard/team',
    ...page(() => import('@/features/dashboard/pages/DashboardTeamPage'), {
      title: 'dashboard:pages.team',
    }),
  },
  {
    path: 'dashboard/stats',
    ...page(() => import('@/features/dashboard/pages/DashboardStatsPage'), {
      title: 'dashboard:pages.stats',
    }),
  },
  // features/conversations
  {
    path: 'inbox',
    ...page(() => import('@/features/conversations/list/ConversationsPage'), {
      title: 'nav:inbox',
      nav: { group: 'main', order: 20, icon: 'inbox', badgeKey: 'conversationsUnread' },
      prefetch: (qc) =>
        import('@/features/conversations/list/queries').then((m) => m.prefetchInbox(qc)),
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
  // features/deals/board (sanoq — «Yangi kelganlar» soni)
  {
    path: 'deals',
    ...page(() => import('@/features/deals/board/BoardPage'), {
      title: 'nav:deals',
      namespaces: ['deals', 'dealsUnsorted'],
      nav: { group: 'sales', order: 30, icon: 'deals', badgeKey: 'dealsUnsorted' },
      prefetch: (qc) =>
        import('@/features/deals/board/queries').then((m) => m.prefetchDealsBoard(qc)),
    }),
  },
  // features/deals/unsorted (menyuda emas: Savdo sahifasidagi tab)
  {
    path: 'deals/unsorted',
    ...page(() => import('@/features/deals/unsorted/pages/UnsortedPage'), {
      title: 'nav:unsorted',
      namespaces: ['dealsUnsorted'],
    }),
  },
  // features/orders
  {
    path: 'orders',
    ...page(() => import('@/features/orders/pages/OrdersPage'), {
      title: 'orders:title',
      permission: 'orders.create',
      nav: { group: 'sales', order: 40, icon: 'orders', label: 'nav:orders' },
      namespaces: ['orders'],
    }),
  },
  {
    path: 'orders/new',
    ...page(() => import('@/features/orders/pages/NewOrderPage'), {
      title: 'orders:newTitle',
      permission: 'orders.create',
      listPath: '/orders',
      namespaces: ['orders'],
    }),
  },
  // features/payments
  {
    path: 'payments',
    ...page(() => import('@/features/payments/pages/PaymentsPage'), {
      title: 'payments:title',
      permission: 'orders.create',
      nav: { group: 'sales', order: 50, icon: 'payments', label: 'nav:payments' },
      namespaces: ['payments'],
    }),
  },
  // features/catalog
  {
    path: 'catalog',
    ...page(() => import('@/features/catalog/pages/CatalogPage'), {
      title: 'catalog:title',
      nav: { group: 'sales', order: 60, icon: 'catalog', label: 'nav:catalog' },
    }),
  },
  {
    // Ichki sahifa (ota — `/catalog`): tanlangan kolodka tafsiloti (avval natijalar yonidagi panel).
    path: 'catalog/item/:itemId',
    ...page(() => import('@/features/catalog/pages/CatalogItemPage'), {
      title: 'catalog:detailPage.title',
    }),
  },
  // features/products
  {
    path: 'products',
    ...page(() => import('@/features/products/pages/ProductsPage'), {
      title: 'products:title',
    }),
  },
  // features/postCalc
  {
    path: 'post',
    ...page(() => import('@/features/postCalc/pages/PostCalcPage'), {
      title: 'postCalc:title',
      segments: ['RETAIL'],
      nav: { group: 'sales', order: 70, icon: 'postCalc', label: 'nav:postCalc' },
      namespaces: ['postCalc'],
    }),
  },
  // features/delivery
  {
    path: 'delivery',
    ...page(() => import('@/features/delivery/pages/DeliveryPage'), {
      title: 'delivery:title',
      permission: 'orders.create',
      nav: { group: 'sales', order: 75, icon: 'delivery', label: 'nav:delivery' },
      namespaces: ['delivery'],
    }),
  },
  {
    path: 'delivery/works',
    ...page(() => import('@/features/delivery/pages/DeliveryWorksPage'), {
      title: 'delivery:tabs.works',
      permission: 'orders.deliver',
      namespaces: ['delivery'],
    }),
  },
  // features/tasks
  {
    path: 'tasks',
    ...page(() => import('@/features/tasks/pages/TasksPage'), {
      title: 'nav:tasks',
      nav: { group: 'main', order: 80, icon: 'tasks', badgeKey: 'tasksOverdue' },
      prefetch: (qc) => import('@/features/tasks/queries').then((m) => m.prefetchTasksBoard(qc)),
    }),
  },
  {
    // Ichki sahifa (ota — `/tasks`): «Bajarilganlar» ro'yxati (avval `?view=done`).
    path: 'tasks/done',
    ...page(() => import('@/features/tasks/pages/DoneTasksPage'), {
      title: 'tasks:pages.done',
    }),
  },
  {
    // Ichki sahifa (ota — `/tasks`): «Xodimlar bo'yicha muddati o'tganlar» (avval o'ng panel).
    path: 'tasks/team',
    ...page(() => import('@/features/tasks/pages/TeamTasksPage'), {
      title: 'tasks:pages.team',
      permission: 'tasks.readAll',
    }),
  },
  // features/clients
  {
    path: 'clients',
    ...page(() => import('@/features/clients/list/ClientsPage'), {
      title: 'nav:clients',
      nav: { group: 'main', order: 90, icon: 'clients' },
      namespaces: ['clients'],
      prefetch: (qc) =>
        import('@/features/clients/list/queries').then((m) => m.prefetchClientsList(qc)),
    }),
  },
  {
    path: 'clients/trash',
    ...page(() => import('@/features/clients/trash/TrashPage'), {
      title: 'clients:trash.title',
      permission: 'clients.trash',
      // F.9.5.3: segment almashsa savat ham o'sha segmentniki bo'ladi; ro'yxatga qaytish shart emas.
    }),
  },
  {
    // Kartaning ichki sahifalari (tablar) — ixtiyoriy segment: `/clients/:id` (Asosiy),
    // `/clients/:id/cars|shop|purchases|complaints|requests|history|extra`. Bitta marshrut — tab
    // almashganda karta qayta yaratilmaydi (avtosaqlash formasi va chat holati saqlanadi).
    path: 'clients/:id/:tab?',
    ...page(() => import('@/features/clients/card/ClientCardPage'), {
      title: 'nav:clients',
      listPath: '/clients',
      namespaces: ['clients', 'clientCard'],
    }),
  },
  // features/staff
  {
    path: 'staff',
    ...page(() => import('@/features/staff/pages/StaffPage'), {
      title: 'staff:title',
      permission: 'users.read',
      nav: { group: 'manage', order: 100, icon: 'users', label: 'nav:staff' },
    }),
  },
  {
    path: 'staff/schedule',
    ...page(() => import('@/features/staff/pages/StaffSchedulePage'), {
      title: 'staff:tabs.schedule',
      permission: 'users.read',
    }),
  },
  // features/payroll
  {
    path: 'payroll',
    ...page(() => import('@/features/payroll/pages/PayrollPage'), {
      title: 'payroll:title',
      anyOf: ['payroll.readAll', 'attendance.self'],
    }),
  },
  {
    path: 'payroll/attendance',
    ...page(() => import('@/features/payroll/pages/PayrollAttendancePage'), {
      title: 'payroll:tabs.attendance',
      permission: 'attendance.manage',
    }),
  },
  {
    path: 'payroll/my',
    ...page(() => import('@/features/payroll/pages/MyPayPage'), {
      title: 'payroll:tabs.mine',
      anyOf: ['payroll.readAll', 'attendance.self'],
      // Oddiy xodimga menyuda «Shaxsiy › Mening oyligim» (adminga — Xodimlar tablari orqali).
      nav: {
        group: 'manage',
        order: 105,
        icon: 'payments',
        personal: true,
        label: 'nav:myPayroll',
        hiddenFor: 'payroll.readAll',
      },
    }),
  },
  {
    path: 'payroll/closed',
    ...page(() => import('@/features/payroll/pages/ClosedMonthsPage'), {
      title: 'payroll:tabs.closed',
      permission: 'payroll.readAll',
    }),
  },
  // features/analytics
  {
    path: 'analytics',
    ...page(() => import('@/features/analytics/pages/AnalyticsPage'), {
      title: 'analytics:title',
      permission: 'analytics.read',
      nav: { group: 'manage', order: 110, icon: 'analytics', label: 'nav:analytics' },
    }),
  },
  {
    path: 'analytics/sales',
    ...page(() => import('@/features/analytics/pages/AnalyticsSalesPage'), {
      title: 'analytics:pages.sales',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'analytics/funnel',
    ...page(() => import('@/features/analytics/pages/AnalyticsFunnelPage'), {
      title: 'analytics:pages.funnel',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'analytics/staff',
    ...page(() => import('@/features/analytics/pages/AnalyticsStaffPage'), {
      title: 'analytics:pages.staff',
      permission: 'analytics.read',
    }),
  },
  // features/control
  {
    path: 'control',
    ...page(() => import('@/features/control/pages/ControlPage'), {
      title: 'control:title',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'control/staff',
    ...page(() => import('@/features/control/pages/ControlStaffPage'), {
      title: 'control:pages.staff',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'control/alerts',
    ...page(() => import('@/features/control/pages/ControlAlertsPage'), {
      title: 'control:pages.alerts',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'control/interventions',
    ...page(() => import('@/features/control/pages/ControlInterventionsPage'), {
      title: 'control:pages.log',
      permission: ['analytics.read', 'interventions.read'],
    }),
  },
  {
    path: 'control/coach',
    ...page(() => import('@/features/control/pages/ControlCoachPage'), {
      title: 'control:pages.coach',
      permission: 'analytics.read',
    }),
  },
  {
    path: 'control/system',
    ...page(() => import('@/features/control/pages/ControlSystemPage'), {
      title: 'control:pages.system',
      permission: 'analytics.read',
    }),
  },
  // features/notifications (menyu punkti yo'q: TopBar qo'ng'irog'i → «Hammasi»)
  {
    path: 'notifications',
    ...page(() => import('@/features/notifications/pages/NotificationsPage'), {
      title: 'notifications:title',
      prefetch: (qc) =>
        import('@/features/notifications/queries').then((m) => m.prefetchNotifications(qc)),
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
          { index: true, element: <HomeRedirect /> },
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

/** Global qidiruvdagi sahifa: statik yo'l, sarlavha kaliti va ota-bola `handle` zanjiri (ruxsat uchun). */
export type SearchablePage = {
  path: string;
  title: string;
  handles: ReadonlyArray<RouteHandle | undefined>;
};
let searchableCache: SearchablePage[] | null = null;

/**
 * Sarlavhali, parametrsiz (`:id`, `*` yo'q) hamma sahifa — menyu punktlari va ichki/tab-sahifalar
 * (D-02 global qidiruv). Filtrsiz; ruxsat `checkAccessAll(handles, ctx)` bilan tekshiriladi.
 */
export function getSearchablePages(): SearchablePage[] {
  if (!searchableCache) {
    const out = new Map<string, SearchablePage>();
    const walk = (list: readonly RouteObject[], base: string, chain: RouteHandle[]) => {
      for (const r of list) {
        const full = trimSlash(joinPath(base, r.path));
        const handle = r.handle as RouteHandle | undefined;
        const handles = handle ? [...chain, handle] : chain;
        if (handle?.title && !/[:*]/.test(full) && !out.has(full))
          out.set(full, { path: full, title: handle.title, handles });
        if (r.children) walk(r.children, full, handles);
      }
    };
    walk(routes, '/', []);
    searchableCache = [...out.values()];
  }
  return searchableCache;
}

let titleCache: Map<string, string> | null = null;

/** Marshrut yo'li bo'yicha sarlavha kaliti (`/control` → `control:title`). Topilmasa `null`. */
export function routeTitleOf(path: string): string | null {
  if (!titleCache) {
    const out = new Map<string, string>();
    const walk = (list: readonly RouteObject[], base: string) => {
      for (const r of list) {
        const full = joinPath(base, r.path);
        const title = (r.handle as RouteHandle | undefined)?.title;
        if (title && !out.has(full)) out.set(full, title);
        if (r.children) walk(r.children, full);
      }
    };
    walk(routes, '/');
    titleCache = out;
  }
  return titleCache.get(path) ?? null;
}

/** Yuqori panel sarlavhasi va yo'li uchun i18n kalitlari (`pageCrumbsOf`). */
export type PageCrumbs = {
  /** Menyu guruhi (`nav:groups.*`): `personal` — admin bo'lmaganning «Shaxsiy» guruhi. */
  group: NavGroup | 'personal' | null;
  /** Yo'ldagi ota sahifa nomi; sahifaning o'zi menyu punkti bo'lsa — uning nomi (takrorlanmaydi). */
  section: string | null;
  /** `<h1>`. */
  heading: string | null;
};

function trimSlash(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

/**
 * Umumiy qoida (maket `data-sarlavha` / `data-yol`), ko'ringan menyu punktlari bo'yicha:
 * - menyu sahifasining o'zi (`/a`): h1 — o'z nomi, yo'l «guruh › sahifa»;
 * - ichki sahifa (`/a/b`, `/a/:id`) va tab-sahifa (`NAV_PARENTS`: `/products` → `/catalog`):
 *   menyuda `/a` (ota) faol, yo'l «guruh › ota › sahifa», h1 — OTA sahifa nomi;
 * - istisno `NAV_PARENT_OWN_HEADING` (`/control` va ichkilari): h1 — o'sha ildiz sahifa nomi.
 * Ota punkt xodimga ko'rinmasa (ruxsat yo'q) — eng uzun mos ko'ringan punkt; u ham yo'q bo'lsa
 * h1 — sahifa nomi, guruh va ota yo'q.
 */
export function pageCrumbsOf(
  pathname: string,
  items: readonly NavItem[],
  title: string | null,
): PageCrumbs {
  const path = trimSlash(pathname);
  const parent = navParentOf(path);
  let best: NavItem | null = parent ? (items.find((i) => i.path === parent) ?? null) : null;
  if (!best) {
    for (const i of items) {
      const p = trimSlash(i.path);
      if (path !== p && !path.startsWith(`${p}/`)) continue;
      if (!best || p.length > trimSlash(best.path).length) best = i;
    }
  }
  if (!best?.handle.nav) return { group: null, section: null, heading: title };
  const nav = best.handle.nav;
  const personal =
    nav.personal === true &&
    items.every((i) => i.handle.nav?.group !== nav.group || i.handle.nav.personal);
  const group = personal ? 'personal' : nav.group;
  const parentTitle = best.handle.title ?? nav.label ?? null;
  if (trimSlash(best.path) === path) return { group, section: title, heading: title };
  const root = navParentRootOf(path);
  const heading =
    root && NAV_PARENT_OWN_HEADING.has(root) ? (routeTitleOf(root) ?? title) : parentTitle;
  return { group, section: parentTitle, heading };
}

/**
 * Yuqori panel `<h1>` i: kompyuterda `pageCrumbsOf().heading` (ota sahifa nomi, sahifa — yo'l
 * satrida). Telefonda yo'l satri chizilmaydi (F.14.4), shuning uchun h1 — sahifaning O'Z nomi
 * («Tovar bazasi», «Bajarilganlar»); nomi bo'lmasa — `heading`.
 */
export function topbarHeadingOf(
  crumbs: Pick<PageCrumbs, 'heading'>,
  title: string | null,
  isMobile: boolean,
): string | null {
  return isMobile ? (title ?? crumbs.heading) : crumbs.heading;
}

/** Menyu filtri — guard'lar bilan bir xil `checkAccess` (F.7.3): ko'ringan punkt ochiladi. */
export function filterNavItems(items: readonly NavItem[], ctx: AccessContext): NavItem[] {
  return items.filter((i) => {
    const hiddenFor = i.handle.nav?.hiddenFor;
    if (hiddenFor && ctx.permissions.has(hiddenFor)) return false;
    return checkAccess(i.handle, ctx) === 'ok';
  });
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

/**
 * Kirgandan keyingi sahifa: `HOME_PATH`, unga kirish bo'lmasa (ruxsat, segment, telefon) —
 * menyudagi birinchi ochiq punkt. Hech biri bo'lmasa `HOME_PATH` (guard «Ruxsat yo'q» chizadi).
 */
export function homePathFor(ctx: AccessContext): string {
  const all = getNavItems();
  const home = all.find((i) => i.path === HOME_PATH);
  if (!home || checkAccess(home.handle, ctx) === 'ok') return HOME_PATH;
  return filterNavItems(all, ctx)[0]?.path ?? HOME_PATH;
}

/** Joriy xodim uchun bosh sahifa (`homePathFor`). */
export function useHomePath(): string {
  const permissions = useAuthStore((s) => s.permissions);
  const segment = useSegment();
  const isMobile = useIsMobile();
  return useMemo(
    () => homePathFor({ permissions, segment, isMobile }),
    [permissions, segment, isMobile],
  );
}
