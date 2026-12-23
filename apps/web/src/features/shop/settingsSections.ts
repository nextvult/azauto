import type { Permission } from '@azauto/shared';

/** «Sozlamalar» bo'limlari ro'yxatiga qator (`SETTINGS_SECTIONS` ga aynan ko'chiriladi). */
export const shopSettingsSections: Array<{
  path: string;
  titleKey: string;
  descriptionKey: string;
  permission: Permission;
  group: 'sales';
}> = [
  {
    path: '/settings/shop',
    titleKey: 'shop:settings.title',
    descriptionKey: 'shop:settings.description',
    permission: 'settings.manage',
    group: 'sales',
  },
];
