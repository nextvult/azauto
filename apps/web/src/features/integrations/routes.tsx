import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * 9-modul sozlama bo'limlari (tz/12 F.8.2: `/settings/channels/*`, `/settings/ai`, `/settings/phone`;
 * manba 01-4 «Kanallar va AI»). `router.tsx` dagi `settingsChildren` ga NISBIY yo'l bilan aynan
 * ko'chiriladi (`routes.consistency.test.ts`). Telefonda yashiriladigan bo'limlar — `desktopOnly`
 * (F.14.4). Ovoz → matn va Suhbat murabbiyi — manba 4.20 va 4.22 dagi alohida bo'limlar.
 */
export const integrationsSettingsRoutes: RouteObject[] = [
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
