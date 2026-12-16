import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (asosiy sessiya ulaydi).
 *
 * - `/inbox` — ro'yxat (chapda) + `<Outlet/>` (o'ngda); `/inbox/:id` — chat (`chat/ChatPane`, F5-Chat).
 * - Menyu punkti `nav.badgeKey` — o'qilmagan suhbatlar soni (`GET /badges` → `conversationsUnread`;
 *   menyudagi hamma sanoq bitta so'rovdan, `app/navBadges.ts`).
 * - `/settings/templates` — «Tayyor javoblar» (`templates.manage`); menyuda yo'q, Sozlamalar ro'yxatidan.
 *   Sozlamalar layouti bo'lsa (`settingsLayoutRoute`) shu qatorni uning bolalariga qo'ying.
 *   Ro'yxat qatori: `./settingsSections.ts`.
 *
 * Ruxsat: inbox marshrutida `permission` yo'q — CRM roli (ADMIN/OPERATOR/WHOLESALE_MANAGER) serverda
 * tekshiriladi (2.18); CRM'ga kirmaydigan rollar (usta, kuryer) tizimga umuman kirmaydi.
 */
export const conversationsRoutes: RouteObject[] = [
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
];

/** Sozlamalar → Tayyor javoblar (F.8.2 `/settings/templates`). */
export const conversationsSettingsRoutes: RouteObject[] = [
  {
    path: 'settings/templates',
    ...page(() => import('@/features/conversations/quickReplies/QuickRepliesPage'), {
      title: 'conversations:quickReplies.title',
      permission: 'templates.manage',
    }),
  },
];
