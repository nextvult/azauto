import type { Permission } from '@azauto/shared';
import { useMemo } from 'react';
import { hasRoutePermission } from '@/app/guards/access';
import { useAuthStore } from '@/auth/authStore';
import { useIsMobile } from '@/lib/useIsMobile';

/**
 * Sozlamalar bo'limlari (F.8.1, manba 4): `/settings` ro'yxati, qidiruv va ichki navigatsiya
 * SHU BITTA jadvaldan. Yangi bo'lim (xodimlar, audit, F2 dagi voronka, taqsimlash, lid manbalari,
 * mijoz maydonlari, keyingi modullar) shu jadvalga bitta qator qo'shadi; marshruti esa
 * `routes.tsx` dagi `settingsLayoutRoute(children)` ga.
 *
 * Guruhlar va tartib maket ichki menyusidagidek (Savdo → Jamoa va mijozlar → Kanallar → Tizim).
 * Maketda yo'q, lekin ishlaydigan bo'limlar (kompaniya, xavfsizlik, ro'yxatlar, audit) — «Tizim» da.
 * `general` hozir bo'sh (eski guruh; bo'sh guruh menyuda chiqmaydi).
 */
export const SETTINGS_GROUPS = ['sales', 'clientsTeam', 'channelsAi', 'system', 'general'] as const;
export type SettingsGroup = (typeof SETTINGS_GROUPS)[number];

export type SettingsSection = {
  /** To'liq yo'l (`/settings/company`). */
  path: string;
  /** i18n kalitlari (`settings:` namespace'ida). */
  titleKey: string;
  descriptionKey: string;
  /**
   * Ichki sahifa sarlavhasidagi (layout) batafsil izoh. Berilmasa — `descriptionKey`;
   * `null` — sahifa izohni o'zi chizadi (layout faqat ikonka va nomni ko'rsatadi).
   */
  introKey?: string | null;
  /** Hammasi kerak (AND) — marshrut `handle.permission` bilan bir xil bo'lishi shart. */
  permission: Permission | Permission[];
  group: SettingsGroup;
  /** F.14.4: telefonda ro'yxatda ko'rinmaydi (kanallar, AI, zaxira…). */
  desktopOnly?: boolean;
};

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  // Sahifalari boshqa feature'larda — bu yerda faqat ro'yxat qatori (feature'lararo import yo'q).
  // features/pipeline (`settingsSections.ts`): manba 4 «Savdo» guruhi.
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
  // features/leadSources (`settingsSections.ts`)
  {
    path: '/settings/lead-sources',
    titleKey: 'leadSources:title',
    descriptionKey: 'leadSources:sectionDescription',
    introKey: 'leadSources:intro',
    permission: 'settings.manage',
    group: 'sales',
  },
  // features/conversations (`settingsSections.ts`): tayyor javoblar.
  {
    path: '/settings/templates',
    titleKey: 'conversations:sections.quickReplies.title',
    descriptionKey: 'conversations:sections.quickReplies.description',
    introKey: null,
    permission: 'templates.manage',
    group: 'sales',
  },
  // features/users, features/audit
  {
    path: '/settings/users',
    titleKey: 'settings:sections.users.title',
    descriptionKey: 'settings:sections.users.description',
    introKey: 'users:intro',
    permission: 'users.manage',
    group: 'clientsTeam',
  },
  // features/customFields (`settingsSections.ts`): manba 4 «Mijozlar va jamoa» boshida.
  {
    path: '/settings/custom-fields',
    titleKey: 'customFields:title',
    descriptionKey: 'customFields:sectionDescription',
    introKey: 'customFields:intro',
    permission: 'settings.manage',
    group: 'clientsTeam',
  },
  // Manba 4 «Mijozlar va jamoa»: Aralashuvlar jurnali (01-4.8) — `GET /interventions`.
  {
    path: '/settings/interventions',
    titleKey: 'interventions:title',
    descriptionKey: 'interventions:sectionDescription',
    introKey: 'interventions:description',
    permission: 'interventions.read',
    group: 'clientsTeam',
  },
  {
    path: '/settings/company',
    titleKey: 'settings:sections.company.title',
    descriptionKey: 'settings:sections.company.description',
    permission: 'settings.manage',
    group: 'system',
  },
  {
    path: '/settings/security',
    titleKey: 'settings:sections.security.title',
    descriptionKey: 'settings:sections.security.description',
    permission: 'settings.manage',
    group: 'system',
  },
  {
    path: '/settings/lists',
    titleKey: 'settings:sections.lists.title',
    descriptionKey: 'settings:sections.lists.description',
    permission: 'settings.manage',
    group: 'system',
  },
  // Texnik audit jurnali (TZ 0.8, `GET /audit`): kirishlar, sessiyalar, sozlamalar — «Tizim».
  {
    path: '/settings/audit',
    titleKey: 'settings:sections.audit.title',
    descriptionKey: 'settings:sections.audit.description',
    introKey: 'audit:description',
    permission: 'audit.read',
    group: 'system',
  },
];

export function filterSections(
  sections: readonly SettingsSection[],
  ctx: { permissions: ReadonlySet<Permission>; isMobile: boolean },
): SettingsSection[] {
  return sections.filter(
    (s) =>
      hasRoutePermission({ permission: s.permission }, ctx.permissions) &&
      !(s.desktopOnly && ctx.isMobile),
  );
}

/** Joriy xodimga ko'rinadigan bo'limlar (ruxsatsiz bo'lim ko'rinmaydi, F.7.4). */
export function useVisibleSections(
  sections: readonly SettingsSection[] = SETTINGS_SECTIONS,
): SettingsSection[] {
  const permissions = useAuthStore((s) => s.permissions);
  const isMobile = useIsMobile();
  return useMemo(
    () => filterSections(sections, { permissions, isMobile }),
    [sections, permissions, isMobile],
  );
}

/** Qidiruv (manba 4: «bo'lim nomi bo'yicha ro'yxatni filtrlaydi»): nom va tavsif, katta-kichik harf farqsiz. */
export function searchSections(
  sections: readonly SettingsSection[],
  query: string,
  translate: (key: string) => string,
): SettingsSection[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [...sections];
  return sections.filter((s) =>
    `${translate(s.titleKey)} ${translate(s.descriptionKey)}`.toLocaleLowerCase().includes(q),
  );
}

/** Guruhlar tartibida (bo'sh guruh tashlanadi). */
export function groupSections(
  sections: readonly SettingsSection[],
): Array<{ group: SettingsGroup; sections: SettingsSection[] }> {
  return SETTINGS_GROUPS.map((group) => ({
    group,
    sections: sections.filter((s) => s.group === group),
  })).filter((g) => g.sections.length > 0);
}
