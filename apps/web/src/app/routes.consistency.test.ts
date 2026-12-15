/**
 * `router.tsx` dagi feature qatorlari `features/<nom>/routes.tsx` dagilar bilan bir xil bo'lsin:
 * ilova jadvali feature sahifalarini faqat lazy `import()` bilan oladi (F.3.1), shuning uchun
 * qatorlar qo'lda ko'chiriladi — farq (ruxsat, sarlavha, menyu) shu yerda ushlanadi.
 */
import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { auditRoutes } from '@/features/audit/routes';
import { authRoutes } from '@/features/auth/routes';
import { unsortedRoutes } from '@/features/deals/unsorted/routes';
import { pipelineRoutes } from '@/features/pipeline/routes';
import { settingsChildRoutes } from '@/features/settings/routes';
import { SETTINGS_SECTIONS } from '@/features/settings/sections';
import { usersRoutes } from '@/features/users/routes';
import type { RouteHandle } from './routePage';
import { routes } from './router';

type Flat = { path: string; handle: RouteHandle | undefined };

function flatten(list: readonly RouteObject[], base = '/', out: Flat[] = []): Flat[] {
  for (const r of list) {
    const full = r.path
      ? r.path.startsWith('/')
        ? r.path
        : `${base.replace(/\/$/, '')}/${r.path}`
      : base;
    out.push({ path: full, handle: r.handle as RouteHandle | undefined });
    if (r.children) flatten(r.children, full, out);
  }
  return out;
}

/** Solishtiriladigan qism: kirish va menyu (yuklash funksiyalari va `ownHeading` emas). */
function contract(h: RouteHandle | undefined) {
  return {
    title: h?.title,
    permission: h?.permission,
    anyOf: h?.anyOf,
    segments: h?.segments,
    nav: h?.nav,
    desktopOnly: h?.desktopOnly,
    listPath: h?.listPath,
  };
}

const app = flatten(routes);

const FEATURES: Array<[string, RouteObject[], string]> = [
  ['auth', authRoutes, '/'],
  ['settings', settingsChildRoutes, '/settings'],
  ['users', usersRoutes, '/'],
  ['audit', auditRoutes, '/'],
  ['pipeline', pipelineRoutes, '/'],
  ['deals/unsorted', unsortedRoutes, '/'],
];

describe('router.tsx ↔ features/*/routes.tsx', () => {
  it.each(FEATURES)('%s: har qator ilova jadvalida bir xil handle bilan', (_name, list, base) => {
    for (const r of flatten(list, base)) {
      const found = app.filter((a) => a.path === r.path && !!a.handle?.title);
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
});
