import type { Permission } from '@azauto/shared';

/**
 * `features/settings/sections.ts` dagi `SETTINGS_SECTIONS` ga qo'shiladigan qator (asosiy sessiya
 * ulaydi; feature'lar bir-birini import qilmagani uchun shakl shu yerda takrorlangan). Guruh manba 4
 * tartibida: «Mijozlar va jamoa» → **Mijoz maydonlari** · Xodimlar va loginlar · … Ruxsat marshrut
 * `handle.permission` bilan bir xil (`routes.tsx`).
 */
export const customFieldsSettingsSections: ReadonlyArray<{
  path: string;
  titleKey: string;
  descriptionKey: string;
  introKey?: string;
  permission: Permission;
  group: 'clientsTeam';
}> = [
  {
    path: '/settings/custom-fields',
    titleKey: 'customFields:title',
    descriptionKey: 'customFields:sectionDescription',
    introKey: 'customFields:intro',
    permission: 'settings.manage',
    group: 'clientsTeam',
  },
];
