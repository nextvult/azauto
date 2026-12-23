import type { Permission } from '@azauto/shared';

/**
 * «Sozlamalar» bo'limlari ro'yxatiga qatorlar (`features/settings/sections.ts` dagi `SETTINGS_SECTIONS`
 * ga aynan ko'chiriladi). Manba 4 «Savdo» guruhi: Avtoxabarlar, Eslatma va smena; qoidalar paneli
 * (6.7 «Sozlamalar → Avtomatika») — «Tizim».
 */
export const automationSettingsSections: Array<{
  path: string;
  titleKey: string;
  descriptionKey: string;
  permission: Permission;
  group: 'sales' | 'system';
}> = [
  {
    path: '/settings/auto-messages',
    titleKey: 'automation:autoMessages.title',
    descriptionKey: 'automation:autoMessages.description',
    permission: 'automation.manage',
    group: 'sales',
  },
  {
    path: '/settings/reminders',
    titleKey: 'automation:reminders.title',
    descriptionKey: 'automation:reminders.description',
    permission: 'settings.manage',
    group: 'sales',
  },
  {
    path: '/settings/automation',
    titleKey: 'automation:title',
    descriptionKey: 'automation:description',
    permission: 'automation.read',
    group: 'system',
  },
];
