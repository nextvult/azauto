import type { SettingsIconName } from './icons';

/** Bo'lim ikonkasi (yo'l bo'yicha; maket ichki menyusidagi belgilar). Noma'lum bo'lim — tishli g'ildirak. */
const SECTION_ICONS: Readonly<Record<string, SettingsIconName>> = {
  '/settings/company': 'store',
  '/settings/security': 'lock',
  '/settings/lists': 'list',
  '/settings/pipeline': 'pipeline',
  '/settings/distribution': 'sort',
  '/settings/lead-sources': 'filter',
  '/settings/custom-fields': 'tag',
  '/settings/users': 'userPlus',
  '/settings/interventions': 'shield',
  '/settings/audit': 'history',
  '/settings/templates': 'reply',
};

export function sectionIcon(path: string): SettingsIconName {
  return SECTION_ICONS[path] ?? 'gear';
}
