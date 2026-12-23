import type { Permission } from '@azauto/shared';
import { useMemo } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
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
import { setNavigationProbe } from '@/ui/historyBack';

// F.7.3 / F.8 / F.16.11–12: marshrutlar jadvali. Menyu ham SHU jadvaldan (`handle.nav`) olinadi:
// modul ulanmagan bo'lsa marshruti yo'q, demak menyu punkti ham yo'q.

// `page()` va `RouteHandle` — `routePage.tsx` da (feature `routes.tsx` lari ham shu nomlar bilan
// `@/app/router` dan olishi mumkin: aylanma import yo'q, chunki bu fayl feature'larni faqat lazy
// `import()` bilan yuklaydi).
export { page };
export type { NavGroup, RouteHandle };

/**
 * Bosh sahifa (F.16.11, tz/09 7.5): kirgandan keyin Ish stoli `/` (`dashboard.read` — har CRM
 * roli). Ruxsat yoki segment yo'l bermasa — `homePathFor`: menyudagi birinchi ochiq punkt.
 */
export const HOME_PATH = '/';

/**
 * Menyu faolligi va yo'l satri umumiy qoida bilan (prefiks): `/a/b…` (masalan `/tasks/done`,
 * `/clients/:id/cars`) ochiq bo'lsa menyudagi `/a` faol (`NavLink`), yo'l «guruh › ota › sahifa»
 * (`TopBar` eng uzun mos menyu punktini oladi) — ichki marshrutlar ro'yxatga yozilmaydi.
 * Bu jadval faqat menyuda punkti yo'q va boshqa punkt PREFIKSI bo'lmagan ildiz sahifalar uchun
 * (maketda boshqa sahifaning tabi, `data-menyu`); ularning ichki yo'llari ham shu qoida bilan.
 * Hozir bunday sahifa yo'q.
 */
export const NAV_PARENTS: Readonly<Record<string, string>> = {};

/**
 * Tab-sahifalardan qaysilarining `<h1>` i ota sahifa nomi EMAS, o'z ildiz sahifasining nomi (maket
 * `data-sarlavha`). Hozir bo'sh.
 */
export const NAV_PARENT_OWN_HEADING: ReadonlySet<string> = new Set<string>();

/** Yo'l `NAV_PARENTS` dagi sahifa (yoki uning ichki yo'li) bo'lsa — o'sha ildiz yo'l. */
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
//   sales:  30 Savdo, 40 Buyurtmalar, 50 To'lovlar, 60 Tovar bazasi
//   manage: 100 Xodimlar, 105 Mening oyligim (faqat admin bo'lmaganlarga), 110 Analitika,
//           120 Sozlamalar
// Menyuda yo'q (maketda tab): Xodim nazorati — `NAV_PARENTS`. Oylik, Davomat, Jadval — `/staff` tablari.
// Katalog (FMSI), Pochta hisoblash, Kuryer va usta — foydalanuvchi qarori bilan olib tashlandi
// (2026-12-16); Tovar bazasi o'shanda Katalog tabidan menyu punktiga aylandi.
//
// Ruxsatlar (manba 01 § 2.2 va 3.1; kalitlar `@azauto/shared` `PERMISSIONS`).
//   hamma CRM roli (kalitsiz): Ish stoli (+ ichki), Suhbatlar, Savdo, Tovar bazasi, Vazifalar,
//     Bajarilganlar, Mijozlar (+ karta), Bildirishnomalar
//   `orders.create` (admin, operator, optom): Buyurtmalar, Yangi buyurtma
//   `receipts.manage` (tz/06 4.20): To'lovlar
//   `dashboard.team` | `payroll.readAll` | `attendance.manage` | `schedule.manage` (admin): Xodimlar
//   `payroll.readOwn` + `attendance.self` (oylik oladigan rollar, admin emas): Mening oyligim
//   `tasks.readAll` (admin): Vazifalar › Jamoa
//   `dashboard.read` (hamma CRM roli): Ish stoli (`/`, tz/09 7.5)
//   `analytics.read` (admin): Analitika (bitta sahifa, tz/09 7.3)
//   `monitor.read` (admin): Sozlamalar › Tizim holati; `backup.read` (admin): Ma'lumot va tiklash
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
  'monitor.read',
  'backup.read',
  'automation.manage',
  'automation.read',
  'integrations.manage',
  'telephony.devices.manage',
  'coach.readAll',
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
  // features/staff (5.6.1 Davomat zonasi, manba 5.5 Oylik stavkalari)
  {
    path: 'attendance',
    ...page(() => import('@/features/staff/pages/AttendanceZonePage'), {
      title: 'staff:zone.title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'payroll',
    ...page(() => import('@/features/staff/pages/PayrollRatesPage'), {
      title: 'payroll:rates.title',
      permission: 'settings.manage',
      namespaces: ['staff'],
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
  // features/settings: 7-modul (tz/09 7.7–7.10; manba 01: 4.7, 4.21, 6, 7; 06: 3.9)
  {
    path: 'system',
    ...page(() => import('@/features/settings/pages/SystemStatusPage'), {
      title: 'settings:sections.system.title',
      permission: 'monitor.read',
      namespaces: ['monitor'],
    }),
  },
  {
    path: 'backup',
    ...page(() => import('@/features/settings/pages/BackupPage'), {
      title: 'settings:sections.backup.title',
      permission: 'backup.read',
      namespaces: ['monitor'],
      desktopOnly: true,
    }),
  },
  {
    path: 'rules-book',
    ...page(() => import('@/features/settings/pages/RulesBookPage'), {
      title: 'settings:sections.rulesBook.title',
      permission: 'settings.manage',
    }),
  },
  // features/automation (6-modul, F.8.2; tz/08 6.7)
  {
    path: 'auto-messages',
    ...page(() => import('@/features/automation/pages/AutoMessagesPage'), {
      title: 'automation:autoMessages.title',
      permission: 'automation.manage',
    }),
  },
  {
    path: 'reminders',
    ...page(() => import('@/features/automation/pages/RemindersPage'), {
      title: 'automation:reminders.title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'automation',
    ...page(() => import('@/features/automation/pages/AutomationRulesPage'), {
      title: 'automation:title',
      permission: 'automation.read',
    }),
  },
  // features/shop (8-modul, tz/10 8.7, 8.3.3)
  {
    path: 'shop',
    ...page(() => import('@/features/shop/pages/ShopSettingsPage'), {
      title: 'shop:settings.title',
      permission: 'settings.manage',
    }),
  },
  // features/integrations (9-modul, F.8.2; manba 01-4 «Kanallar va AI»)
  {
    path: 'channels/telegram',
    ...page(() => import('@/features/integrations/pages/TelegramPage'), {
      title: 'integrations:title.telegram',
      permission: 'integrations.manage',
      desktopOnly: true,
    }),
  },
  {
    path: 'channels/telegram-accounts',
    ...page(() => import('@/features/integrations/pages/TelegramAccountsPage'), {
      title: 'integrations:title.telegramAccounts',
      permission: 'integrations.manage',
      desktopOnly: true,
    }),
  },
  {
    path: 'channels/whatsapp',
    ...page(() => import('@/features/integrations/pages/WhatsappPage'), {
      title: 'integrations:title.whatsapp',
      permission: 'integrations.manage',
      desktopOnly: true,
    }),
  },
  {
    path: 'channels/instagram',
    ...page(() => import('@/features/integrations/pages/InstagramPage'), {
      title: 'integrations:title.instagram',
      permission: 'integrations.manage',
      desktopOnly: true,
    }),
  },
  {
    path: 'channels/messenger',
    ...page(() => import('@/features/integrations/pages/MessengerPage'), {
      title: 'integrations:title.messenger',
      permission: 'integrations.manage',
      desktopOnly: true,
    }),
  },
  {
    path: 'channels/sms',
    ...page(() => import('@/features/integrations/pages/SmsPage'), {
      title: 'integrations:title.sms',
      permission: 'integrations.manage',
      desktopOnly: true,
    }),
  },
  {
    path: 'phone',
    ...page(() => import('@/features/integrations/pages/PhonePage'), {
      title: 'integrations:title.phone',
      permission: 'telephony.devices.manage',
    }),
  },
  {
    path: 'ai',
    ...page(() => import('@/features/integrations/pages/AiPage'), {
      title: 'integrations:title.ai',
      permission: 'integrations.manage',
      desktopOnly: true,
    }),
  },
  {
    path: 'stt',
    ...page(() => import('@/features/integrations/pages/SttPage'), {
      title: 'integrations:title.stt',
      permission: 'integrations.manage',
      desktopOnly: true,
    }),
  },
  {
    path: 'coach',
    ...page(() => import('@/features/integrations/pages/CoachPage'), {
      title: 'integrations:title.coach',
      permission: 'coach.readAll',
    }),
  },
];

const featureRoutes: RouteObject[] = [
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
  // features/shop (8-modul xodim tomoni, tz/10 8.3.7)
  {
    path: 'shop-orders',
    ...page(() => import('@/features/shop/pages/ShopOrdersPage'), {
      title: 'shop:orders.title',
      permission: 'shop.orders',
      nav: {
        group: 'sales',
        order: 55,
        icon: 'store',
        label: 'nav:shop',
        requiresSetting: 'shop.enabled',
      },
    }),
  },
  // features/payments
  {
    path: 'payments',
    ...page(() => import('@/features/payments/pages/PaymentsPage'), {
      title: 'payments:title',
      permission: 'receipts.manage',
      nav: { group: 'sales', order: 50, icon: 'payments', label: 'nav:payments' },
      namespaces: ['payments'],
    }),
  },
  // features/products
  {
    path: 'products',
    ...page(() => import('@/features/products/pages/ProductsPage'), {
      title: 'products:title',
      nav: { group: 'sales', order: 60, icon: 'products', label: 'nav:products' },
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
  // features/staff (5-modul: Xodimlar va Mening oyligim, F.8.2)
  {
    path: 'staff',
    ...page(() => import('@/features/staff/pages/StaffPage'), {
      title: 'staff:title',
      anyOf: ['dashboard.team', 'payroll.readAll', 'attendance.manage', 'schedule.manage'],
      nav: { group: 'manage', order: 100, icon: 'users', label: 'nav:staff' },
      namespaces: ['payroll'],
    }),
  },
  {
    path: 'staff/payroll',
    ...page(() => import('@/features/staff/pages/MyPayrollPage'), {
      title: 'payroll:title',
      permission: ['payroll.readOwn', 'attendance.self'],
      nav: {
        group: 'manage',
        order: 105,
        icon: 'payments',
        personal: true,
        label: 'nav:myPayroll',
      },
      namespaces: ['staff'],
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
          // features/dashboard — bosh sahifa `/` (Ish stoli, F.16.11, tz/09 7.5)
          {
            index: true,
            ...page(() => import('@/features/dashboard/pages/DashboardPage'), {
              title: 'dashboard:title',
              permission: 'dashboard.read',
              namespaces: ['monitor'],
              nav: { group: 'main', order: 10, icon: 'dashboard', label: 'nav:dashboard' },
            }),
          },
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
  const router = createBrowserRouter(routes);
  // B4: oyna yopilganda `history.go(-1)` navigatsiya tugaguncha kutadi (ui/historyBack.ts).
  setNavigationProbe({
    busy: () => router.state.navigation.state !== 'idle',
    subscribe: (cb) => router.subscribe(cb),
  });
  return router;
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

let titleCache: Map<string, string> | null = null;

/** Marshrut yo'li bo'yicha sarlavha kaliti (`/analytics` → `analytics:title`). Topilmasa `null`. */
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
 * - ichki sahifa (`/a/b`, `/a/:id`) va tab-sahifa (`NAV_PARENTS`: `/a` → `/b`):
 *   menyuda `/a` (ota) faol, yo'l «guruh › ota › sahifa», h1 — OTA sahifa nomi;
 * - istisno `NAV_PARENT_OWN_HEADING` (ildiz va ichkilari): h1 — o'sha ildiz sahifa nomi.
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
export function filterNavItems(
  items: readonly NavItem[],
  ctx: AccessContext,
  settings?: Partial<Record<'shop.enabled', unknown>>,
): NavItem[] {
  return items.filter((i) => {
    const hiddenFor = i.handle.nav?.hiddenFor;
    if (hiddenFor && ctx.permissions.has(hiddenFor)) return false;
    // `requiresSetting`: ochiq sozlama `true` bo'lmaguncha (yuklanmagan bo'lsa ham) menyuda yo'q.
    const required = i.handle.nav?.requiresSetting;
    if (required && settings?.[required] !== true) return false;
    return checkAccess(i.handle, ctx) === 'ok';
  });
}

/** Joriy xodimga ko'rinadigan punktlar: ruxsat, segment, telefonda `desktopOnly` va `requiresSetting`. */
export function useNavItems(): NavItem[] {
  const permissions = useAuthStore((s) => s.permissions);
  const segment = useSegment();
  const isMobile = useIsMobile();
  const settings = usePublicSettingsQuery().data;
  return useMemo(
    () => filterNavItems(getNavItems(), { permissions, segment, isMobile }, settings),
    [permissions, segment, isMobile, settings],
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
