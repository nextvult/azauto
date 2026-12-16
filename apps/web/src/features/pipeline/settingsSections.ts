import type { Permission } from '@azauto/shared';

/**
 * «Sozlamalar» bo'limlari ro'yxatiga qatorlar (`features/settings/sections.ts` shaklida; asosiy sessiya
 * u fayl paydo bo'lgach birlashtiradi). `group`: manba 4-bo'lim «Savdo» guruhi.
 */
export type SettingsSection = {
  path: string;
  titleKey: string;
  descriptionKey: string;
  introKey?: string;
  permission: Permission;
  group: 'sales';
};

export const pipelineSettingsSections: SettingsSection[] = [
  {
    path: '/settings/pipeline',
    titleKey: 'pipeline:title',
    descriptionKey: 'pipeline:description',
    introKey: 'pipeline:description',
    permission: 'settings.manage',
    group: 'sales',
  },
  {
    path: '/settings/distribution',
    titleKey: 'pipeline:distribution.title',
    descriptionKey: 'pipeline:distribution.description',
    introKey: 'pipeline:distribution.description',
    permission: 'settings.manage',
    group: 'sales',
  },
];
