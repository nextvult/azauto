/**
 * `router.tsx` dagi feature qatorlari `features/<nom>/routes.tsx` dagilar bilan bir xil bo'lsin:
 * ilova jadvali feature sahifalarini faqat lazy `import()` bilan oladi (F.3.1), shuning uchun
 * qatorlar qo'lda ko'chiriladi — farq (ruxsat, sarlavha, menyu) shu yerda ushlanadi.
 */
import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { auditRoutes } from '@/features/audit/routes';
import { authRoutes } from '@/features/auth/routes';
import { clientsRoutes } from '@/features/clients/routes';
import { conversationsRoutes, conversationsSettingsRoutes } from '@/features/conversations/routes';
import { conversationsSettingsSections } from '@/features/conversations/settingsSections';
import { customFieldsRoutes } from '@/features/customFields/routes';
import { customFieldsSettingsSections } from '@/features/customFields/settingsSections';
import { dealsRoutes } from '@/features/deals/routes';
import { unsortedRoutes } from '@/features/deals/unsorted/routes';
import { leadSourcesRoutes } from '@/features/leadSources/routes';
import { leadSourcesSettingsSections } from '@/features/leadSources/settingsSections';
import { notificationsRoutes } from '@/features/notifications/routes';
import { pipelineRoutes } from '@/features/pipeline/routes';
import { pipelineSettingsSections } from '@/features/pipeline/settingsSections';
import { publicFormRoutes } from '@/features/publicForm/routes';
import { settingsChildRoutes } from '@/features/settings/routes';
import { SETTINGS_SECTIONS } from '@/features/settings/sections';
import { tasksRoutes } from '@/features/tasks/routes';
import { usersRoutes } from '@/features/users/routes';
import type { RouteHandle } from './routePage';
import { routes, SETTINGS_ANY_OF } from './router';

type Flat = { path: string; index: boolean; handle: RouteHandle | undefined };

function flatten(list: readonly RouteObject[], base = '/', out: Flat[] = []): Flat[] {
  for (const r of list) {
    const full = r.path
      ? r.path.startsWith('/')
        ? r.path
        : `${base.replace(/\/$/, '')}/${r.path}`
      : base;
    out.push({ path: full, index: r.index === true, handle: r.handle as RouteHandle | undefined });
    if (r.children) flatten(r.children, full, out);
  }
  return out;
}

/** Solishtiriladigan qism: kirish va menyu (yuklash funksiyalari emas). */
function contract(h: RouteHandle | undefined) {
  return {
    title: h?.title,
    permission: h?.permission,
    anyOf: h?.anyOf,
    segments: h?.segments,
    nav: h?.nav,
    desktopOnly: h?.desktopOnly,
    listPath: h?.listPath,
    namespaces: h?.namespaces,
  };
}

const app = flatten(routes);

const FEATURES: Array<[string, RouteObject[], string]> = [
  ['auth', authRoutes, '/'],
  ['settings', settingsChildRoutes, '/settings'],
  ['users', usersRoutes, '/'],
  ['audit', auditRoutes, '/'],
  ['pipeline', pipelineRoutes, '/'],
  ['deals', dealsRoutes, '/'],
  ['deals/unsorted', unsortedRoutes, '/'],
  ['clients', clientsRoutes, '/'],
  ['conversations', conversationsRoutes, '/'],
  ['conversations (sozlama)', conversationsSettingsRoutes, '/'],
  ['tasks', tasksRoutes, '/'],
  ['notifications', notificationsRoutes, '/'],
  ['leadSources', leadSourcesRoutes, '/'],
  ['customFields', customFieldsRoutes, '/'],
  ['publicForm', publicFormRoutes, '/'],
];

describe('router.tsx ↔ features/*/routes.tsx', () => {
  it.each(FEATURES)('%s: har qator ilova jadvalida bir xil handle bilan', (_name, list, base) => {
    for (const r of flatten(list, base)) {
      // Sarlavhasiz qator (ochiq forma) ham bo'lishi mumkin: yo'l bo'yicha.
      const found = app.filter(
        (a) => a.path === r.path && a.index === r.index && (!!a.handle?.title || !r.handle?.title),
      );
      expect(found, r.path).toHaveLength(1);
      expect(contract(found[0]!.handle), r.path).toEqual(contract(r.handle));
    }
  });

  it("Sozlamalar bo'limlari: har qatorning marshruti bor va ruxsati bir xil", () => {
    for (const s of SETTINGS_SECTIONS) {
      const route = app.find((a) => a.path === s.path && a.handle?.title);
      expect(route, s.path).toBeDefined();
      expect(route!.handle!.permission, s.path).toEqual(s.permission);
    }
  });

  it("ochiq forma `/f/:slug` — Shell va guard'lardan tashqarida, `*` dan oldin", () => {
    const root = routes[0]!.children!;
    const idx = root.findIndex((r) => r.path === publicFormRoutes[0]!.path);
    expect(idx).toBeGreaterThan(-1);
    expect(root[idx]!.element).toBeUndefined();
    const star = root.findIndex((r) => r.children?.some((c) => c.path === '*'));
    expect(idx).toBeLessThan(star);
  });

  it("feature'lardagi bo'lim qatorlari `SETTINGS_SECTIONS` da aynan bor", () => {
    for (const row of [
      ...pipelineSettingsSections,
      ...leadSourcesSettingsSections,
      ...customFieldsSettingsSections,
      ...conversationsSettingsSections,
    ]) {
      // `introKey` (ichki sahifa sarlavhasi izohi) — faqat layout uchun, registrda qo'shimcha bo'lishi mumkin.
      expect(
        SETTINGS_SECTIONS.find((s) => s.path === row.path),
        row.path,
      ).toMatchObject(row);
    }
  });

  it("«Sozlamalar» punkti: kamida bitta bo'limga ruxsat (anyOf = bo'limlar ruxsatlari)", () => {
    const perms = new Set(SETTINGS_SECTIONS.flatMap((s) => [s.permission].flat()));
    expect(new Set(SETTINGS_ANY_OF)).toEqual(perms);
  });
});
