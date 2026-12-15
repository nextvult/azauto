import type { Permission } from '@azauto/shared';

/**
 * `features/settings/sections.ts` dagi `SETTINGS_SECTIONS` ga qo'yiladigan qator (asosiy sessiya ulaydi;
 * feature'lar bir-birini import qilmaydi, shuning uchun shakl shu yerda `SettingsSection` bilan bir xil).
 * Kalitlar `conversations` namespace'ida (`settings` namespace'iga tegilmaydi).
 */
export const conversationsSettingsSections: ReadonlyArray<{
  path: string;
  titleKey: string;
  descriptionKey: string;
  permission: Permission | Permission[];
  group: 'general' | 'sales' | 'clientsTeam' | 'channelsAi' | 'system';
  desktopOnly?: boolean;
}> = [
  {
    path: '/settings/templates',
    titleKey: 'conversations:sections.quickReplies.title',
    descriptionKey: 'conversations:sections.quickReplies.description',
    permission: 'templates.manage',
    group: 'channelsAi',
  },
];
