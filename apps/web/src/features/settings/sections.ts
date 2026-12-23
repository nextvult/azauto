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
    permission: 'settings.manage',
    group: 'sales',
  },
  {
    path: '/settings/distribution',
    titleKey: 'pipeline:distribution.title',
    descriptionKey: 'pipeline:distribution.description',
    permission: 'settings.manage',
    group: 'sales',
  },
  // features/leadSources (`settingsSections.ts`)
  {
    path: '/settings/lead-sources',
    titleKey: 'leadSources:title',
    descriptionKey: 'leadSources:sectionDescription',
    permission: 'settings.manage',
    group: 'sales',
  },
  // features/conversations (`settingsSections.ts`): tayyor javoblar.
  {
    path: '/settings/templates',
    titleKey: 'conversations:sections.quickReplies.title',
    descriptionKey: 'conversations:sections.quickReplies.description',
    permission: 'templates.manage',
    group: 'sales',
  },
  // features/automation (`settingsSections.ts`): manba 4 «Savdo» — Avtoxabarlar, Eslatma va smena.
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
  // features/shop (`settingsSections.ts`): mobil do'kon sozlamalari va bannerlar (tz/10 8.7, 8.3.3).
  {
    path: '/settings/shop',
    titleKey: 'shop:settings.title',
    descriptionKey: 'shop:settings.description',
    permission: 'settings.manage',
    group: 'sales',
  },
  // features/users, features/audit
  {
    path: '/settings/users',
    titleKey: 'settings:sections.users.title',
    descriptionKey: 'settings:sections.users.description',
    permission: 'users.manage',
    group: 'clientsTeam',
  },
  // features/customFields (`settingsSections.ts`): manba 4 «Mijozlar va jamoa» boshida.
  {
    path: '/settings/custom-fields',
    titleKey: 'customFields:title',
    descriptionKey: 'customFields:sectionDescription',
    permission: 'settings.manage',
    group: 'clientsTeam',
  },
  // features/staff (5-modul): davomat zonasi (5.6.1) va oylik stavkalari (manba 05: 5.5).
  {
    path: '/settings/attendance',
    titleKey: 'staff:zone.title',
    descriptionKey: 'settings:sections.attendance.description',
    permission: 'settings.manage',
    group: 'clientsTeam',
  },
  {
    path: '/settings/payroll',
    titleKey: 'payroll:rates.title',
    descriptionKey: 'settings:sections.payroll.description',
    permission: 'settings.manage',
    group: 'clientsTeam',
  },
  // Manba 4 «Mijozlar va jamoa»: Aralashuvlar jurnali (01-4.8) — `GET /interventions`.
  {
    path: '/settings/interventions',
    titleKey: 'interventions:title',
    descriptionKey: 'interventions:sectionDescription',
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
    permission: 'audit.read',
    group: 'system',
  }, // 7-modul (manba 01: 3.1 «Tizim: Tizim holati · Zaxira va tarix»; 06: 3.9 qoidalar kitobi).
  {
    path: '/settings/system',
    titleKey: 'settings:sections.system.title',
    descriptionKey: 'settings:sections.system.description',
    permission: 'monitor.read',
    group: 'system',
  },
  {
    path: '/settings/backup',
    titleKey: 'settings:sections.backup.title',
    descriptionKey: 'settings:sections.backup.description',
    permission: 'backup.read',
    group: 'system',
    desktopOnly: true,
  },
  {
    path: '/settings/rules-book',
    titleKey: 'settings:sections.rulesBook.title',
    descriptionKey: 'settings:sections.rulesBook.description',
    permission: 'settings.manage',
    group: 'system',
  },
  // features/integrations (`settingsSections.ts`): 9-modul, manba 01-4 «Kanallar va AI» (F.8.2, F.14.4).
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
  // features/automation: qoidalar holati paneli (tz/08 6.7 «Sozlamalar → Avtomatika»).
  {
    path: '/settings/automation',
    titleKey: 'automation:title',
    descriptionKey: 'automation:description',
    permission: 'automation.read',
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
