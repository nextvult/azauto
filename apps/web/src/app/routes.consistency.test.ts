/**
 * `router.tsx` dagi feature qatorlari `features/<nom>/routes.tsx` dagilar bilan bir xil bo'lsin:
 * ilova jadvali feature sahifalarini faqat lazy `import()` bilan oladi (F.3.1), shuning uchun
 * qatorlar qo'lda ko'chiriladi — farq (ruxsat, sarlavha, menyu) shu yerda ushlanadi.
 */
import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { auditRoutes } from '@/features/audit/routes';
import { automationSettingsRoutes } from '@/features/automation/routes';
import { automationSettingsSections } from '@/features/automation/settingsSections';
import { shopRoutes, shopSettingsRoutes } from '@/features/shop/routes';
import { shopSettingsSections } from '@/features/shop/settingsSections';
import { integrationsSettingsRoutes } from '@/features/integrations/routes';
import { integrationsSettingsSections } from '@/features/integrations/settingsSections';
import { authRoutes } from '@/features/auth/routes';
import { staffRoutes, staffSettingsRoutes } from '@/features/staff/routes';
import { productsRoutes } from '@/features/products/routes';
import { paymentsRoutes } from '@/features/payments/routes';
import { ordersRoutes } from '@/features/orders/routes';
import { dashboardRoutes } from '@/features/dashboard/routes';
import { analyticsRoutes } from '@/features/analytics/routes';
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
import { getNavItems, navParentOf, routes, SETTINGS_ANY_OF } from './router';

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
    // Funksiya — solishtirib bo'lmaydi; bor-yo'qligi bir xil bo'lsin (oldindan yuklash unutilmasin).
    prefetch: typeof h?.prefetch,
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
  ['analytics', analyticsRoutes, '/'],
  ['dashboard', dashboardRoutes, '/'],
  ['orders', ordersRoutes, '/'],
  ['payments', paymentsRoutes, '/'],
  ['products', productsRoutes, '/'],
  ['staff', staffRoutes, '/'],
  ['staff (sozlama)', staffSettingsRoutes, '/'],
  ['automation (sozlama)', automationSettingsRoutes, '/settings'],
  ['shop', shopRoutes, '/'],
  ['shop (sozlama)', shopSettingsRoutes, '/settings'],
  ['integrations (sozlama)', integrationsSettingsRoutes, '/settings'],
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
      ...automationSettingsSections,
      ...shopSettingsSections,
      ...integrationsSettingsSections,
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

  it('teskari: ilova jadvalidagi har feature qatori biror `routes.tsx` da bor', () => {
    const known = new Set(
      FEATURES.flatMap(([, list, base]) => flatten(list, base).map((r) => r.path)),
    );
    const shellOnly = new Set(['/', '/403', '*', '/*', '/settings']);
    for (const a of app) {
      if (!a.handle?.title || shellOnly.has(a.path)) continue;
      expect(known.has(a.path), a.path).toBe(true);
    }
  });

  it('ichki qoida: menyuda yo`q har sahifaning ota punkti bor (prefiks yoki `NAV_PARENTS`)', () => {
    const navPaths = getNavItems().map((i) => i.path.replace(/\/+$/, ''));
    // Menyuda ham, ota punktda ham yo'q sahifalar (ataylab): TopBar qo'ng'irog'i, kirish, holat sahifalari.
    const standalone = new Set(['/notifications', '/login', '/403', '/*', '/f/:slug', '/']);
    for (const a of app) {
      if (!a.handle?.title || a.handle.nav || standalone.has(a.path)) continue;
      const parent =
        navParentOf(a.path) ??
        navPaths.find((p) => a.path === p || a.path.startsWith(`${p}/`)) ??
        null;
      expect(parent, a.path).not.toBeNull();
    }
  });
});
