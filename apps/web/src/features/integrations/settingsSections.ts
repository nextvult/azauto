import type { Permission } from '@azauto/shared';

/**
 * «Sozlamalar» bo'limlari ro'yxatiga qatorlar (`SETTINGS_SECTIONS` ga aynan ko'chiriladi), manba 01-4
 * «Kanallar va AI» tartibida. `descriptionKey` — bo'limlar qidiruvi uchun (sahifada ko'rsatilmaydi).
 */
export const integrationsSettingsSections: Array<{
  path: string;
  titleKey: string;
  descriptionKey: string;
  permission: Permission;
  group: 'channelsAi';
  desktopOnly?: boolean;
}> = [
  {
    path: '/settings/channels/telegram',
    titleKey: 'integrations:title.telegram',
    descriptionKey: 'integrations:search.telegram',
    permission: 'integrations.manage',
    group: 'channelsAi',
    desktopOnly: true,
  },
  {
    path: '/settings/channels/telegram-accounts',
    titleKey: 'integrations:title.telegramAccounts',
    descriptionKey: 'integrations:search.telegramAccounts',
    permission: 'integrations.manage',
    group: 'channelsAi',
    desktopOnly: true,
  },
  {
    path: '/settings/channels/whatsapp',
    titleKey: 'integrations:title.whatsapp',
    descriptionKey: 'integrations:search.whatsapp',
    permission: 'integrations.manage',
    group: 'channelsAi',
    desktopOnly: true,
  },
  {
    path: '/settings/channels/instagram',
    titleKey: 'integrations:title.instagram',
    descriptionKey: 'integrations:search.instagram',
    permission: 'integrations.manage',
    group: 'channelsAi',
    desktopOnly: true,
  },
  {
    path: '/settings/channels/messenger',
    titleKey: 'integrations:title.messenger',
    descriptionKey: 'integrations:search.messenger',
    permission: 'integrations.manage',
    group: 'channelsAi',
    desktopOnly: true,
  },
  {
    path: '/settings/channels/sms',
    titleKey: 'integrations:title.sms',
    descriptionKey: 'integrations:search.sms',
    permission: 'integrations.manage',
    group: 'channelsAi',
    desktopOnly: true,
  },
  {
    path: '/settings/phone',
    titleKey: 'integrations:title.phone',
    descriptionKey: 'integrations:search.phone',
    permission: 'telephony.devices.manage',
    group: 'channelsAi',
  },
  {
    path: '/settings/ai',
    titleKey: 'integrations:title.ai',
    descriptionKey: 'integrations:search.ai',
    permission: 'integrations.manage',
    group: 'channelsAi',
    desktopOnly: true,
  },
  {
    path: '/settings/stt',
    titleKey: 'integrations:title.stt',
    descriptionKey: 'integrations:search.stt',
    permission: 'integrations.manage',
    group: 'channelsAi',
    desktopOnly: true,
  },
  {
    path: '/settings/coach',
    titleKey: 'integrations:title.coach',
    descriptionKey: 'integrations:search.coach',
    permission: 'coach.readAll',
    group: 'channelsAi',
  },
];
