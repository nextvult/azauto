import type { Permission } from '@azauto/shared';

/**
 * `features/settings/sections.ts` dagi `SETTINGS_SECTIONS` ga qo'shiladigan qator (asosiy sessiya
 * ulaydi; feature'lar bir-birini import qilmagani uchun shakl shu yerda takrorlangan). Guruh manba 4
 * tartibida: «Savdo» → Voronka · Taqsimlash · **Lid manbalari**. Ruxsat marshrut `handle.permission`
 * bilan bir xil (`routes.tsx`).
 */
export const leadSourcesSettingsSections: ReadonlyArray<{
  path: string;
  titleKey: string;
  descriptionKey: string;
  introKey?: string;
  permission: Permission;
  group: 'sales';
}> = [
  {
    path: '/settings/lead-sources',
    titleKey: 'leadSources:title',
    descriptionKey: 'leadSources:sectionDescription',
    introKey: 'leadSources:intro',
    permission: 'settings.manage',
    group: 'sales',
  },
];
