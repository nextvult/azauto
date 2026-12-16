/**
 * Rol cheklovi va yuqori panel sarlavhasi — sof funksiyalar (`router.tsx`): `filterNavItems`,
 * `homePathFor`, `pageCrumbsOf`. Rollar va kalitlar `@azauto/shared` dagi haqiqiy jadvaldan.
 */
import { permissionsOf, ROLE_SEGMENT, type Role, type Segment } from '@azauto/shared';
import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { checkAccessAll, type AccessContext } from './guards/access';
import type { RouteHandle } from './routePage';
import {
  filterNavItems,
  getNavItems,
  HOME_PATH,
  homePathFor,
  NAV_PARENT_OWN_HEADING,
  navParentOf,
  navParentRootOf,
  pageCrumbsOf,
  routes,
  topbarHeadingOf,
  routeTitleOf,
} from './router';

const ctxOf = (
  role: Role,
  segment: Segment = ROLE_SEGMENT[role] ?? 'RETAIL',
  isMobile = false,
): AccessContext => ({
  permissions: permissionsOf(role),
  segment,
  isMobile,
});

const menuOf = (ctx: AccessContext) => filterNavItems(getNavItems(), ctx).map((i) => i.path);

type Row = { path: string; handles: Array<RouteHandle | undefined>; title: string | undefined };

/** Shell ichidagi hamma sarlavhali marshrut: yo'l va ota-bola zanjiridagi `handle` lar. */
function shellRows(): Row[] {
  const shell = routes[0]!.children!.find((r) => r.children?.some((c) => c.path === 'dashboard'))!;
  const out: Row[] = [];
  const walk = (
    list: readonly RouteObject[],
    base: string,
    chain: Array<RouteHandle | undefined>,
  ) => {
    for (const r of list) {
      const full = r.path ? `${base.replace(/\/$/, '')}/${r.path}` : base;
      const handles = [...chain, r.handle as RouteHandle | undefined];
      const title = (r.handle as RouteHandle | undefined)?.title;
      if (title) out.push({ path: full, handles, title });
      if (r.children) walk(r.children, full, handles);
    }
  };
  walk(shell.children!, '/', []);
  return out;
}

/** `:id` → namuna qiymat, ixtiyoriy `:tab?` → olib tashlanadi. */
const concrete = (path: string) => path.replace(/\/:[^/]+\?/g, '').replace(/:[^/]+/g, 'x1');

const access = (role: Role, path: string, segment: Segment = 'RETAIL') => {
  const row = shellRows().find((r) => r.path === path);
  if (!row) throw new Error(`marshrut yo'q: ${path}`);
  return checkAccessAll(row.handles, ctxOf(role, segment));
};

describe('rol cheklovi (manba 01 § 2.2, 3.1)', () => {
  it('menyu: admin — hamma 13 punkt («Mening oyligim» yo`q)', () => {
    expect(menuOf(ctxOf('ADMIN'))).toEqual([
      '/dashboard',
      '/inbox',
      '/deals',
      '/orders',
      '/payments',
      '/catalog',
      '/post',
      '/delivery',
      '/tasks',
      '/clients',
      '/staff',
      '/analytics',
      '/settings',
    ]);
  });

  it('menyu: operator — admin sahifalarisiz, «Mening oyligim» bilan', () => {
    expect(menuOf(ctxOf('OPERATOR'))).toEqual([
      '/dashboard',
      '/inbox',
      '/deals',
      '/orders',
      '/payments',
      '/catalog',
      '/post',
      '/delivery',
      '/tasks',
      '/clients',
      '/payroll/my',
    ]);
  });

  it('menyu: optom menejer — Pochta hisoblash yo`q (faqat Dona)', () => {
    const menu = menuOf(ctxOf('WHOLESALE_MANAGER', 'WHOLESALE'));
    expect(menu).not.toContain('/post');
    expect(menu).toEqual(menuOf(ctxOf('OPERATOR')).filter((p) => p !== '/post'));
  });

  it('admin Optom rejimida — Pochta hisoblash menyuda yo`q, manzil «segment» sahifasi', () => {
    expect(menuOf(ctxOf('ADMIN', 'WHOLESALE'))).not.toContain('/post');
    expect(access('ADMIN', '/post', 'WHOLESALE')).toBe('segment');
  });

  it.each([
    '/staff',
    '/staff/schedule',
    '/payroll/attendance',
    '/payroll/closed',
    '/tasks/team',
    '/delivery/works',
    '/analytics',
    '/analytics/sales',
    '/analytics/funnel',
    '/analytics/staff',
    '/control',
    '/control/staff',
    '/control/alerts',
    '/control/interventions',
    '/control/coach',
    '/control/system',
    '/settings/company',
    '/settings/users',
    '/settings/audit',
  ])('%s — operator va optom menejerga 403, adminga ochiq', (path) => {
    expect(access('OPERATOR', path)).toBe('forbidden');
    expect(access('WHOLESALE_MANAGER', path, 'WHOLESALE')).toBe('forbidden');
    expect(access('ADMIN', path)).toBe('ok');
  });

  it.each([
    '/dashboard',
    '/dashboard/team',
    '/dashboard/stats',
    '/orders',
    '/orders/new',
    '/payments',
    '/catalog',
    '/catalog/item/:itemId',
    '/products',
    '/delivery',
    '/tasks/done',
    '/payroll',
    '/payroll/my',
    '/deals/unsorted',
    '/notifications',
  ])('%s — hamma CRM roliga ochiq', (path) => {
    for (const role of ['ADMIN', 'OPERATOR', 'WHOLESALE_MANAGER'] as const) {
      expect(access(role, path, ROLE_SEGMENT[role] ?? 'RETAIL'), role).toBe('ok');
    }
  });

  it('usta va kuryer: ruxsatlari bo`sh — faqat kalitsiz sahifalar qoladi (CRM`ga kirmaydi)', () => {
    for (const role of ['MASTER', 'COURIER'] as const) {
      expect(menuOf(ctxOf(role))).not.toContain('/orders');
      expect(menuOf(ctxOf(role))).not.toContain('/staff');
      expect(menuOf(ctxOf(role))).not.toContain('/analytics');
    }
  });

  it('har menyu punkti — o`sha rolga haqiqatan ochiladi (guard bilan bir xil)', () => {
    for (const role of ['ADMIN', 'OPERATOR', 'WHOLESALE_MANAGER'] as const) {
      const ctx = ctxOf(role);
      for (const p of menuOf(ctx)) {
        const row = shellRows().find((r) => r.path === p);
        expect(row && checkAccessAll(row.handles, ctx), `${role} ${p}`).toBe('ok');
      }
    }
  });
});

describe('homePathFor: kirgandan keyingi sahifa', () => {
  it('hamma CRM roliga — Ish stoli', () => {
    expect(homePathFor(ctxOf('ADMIN'))).toBe(HOME_PATH);
    expect(homePathFor(ctxOf('OPERATOR'))).toBe(HOME_PATH);
    expect(homePathFor(ctxOf('WHOLESALE_MANAGER', 'WHOLESALE'))).toBe(HOME_PATH);
  });

  it('bosh sahifa ochilmasa — menyudagi birinchi ochiq punkt', () => {
    const home = getNavItems().find((i) => i.path === HOME_PATH)!;
    const saved = home.handle.permission;
    try {
      home.handle.permission = 'analytics.read';
      expect(homePathFor(ctxOf('OPERATOR'))).toBe('/inbox');
      expect(homePathFor(ctxOf('ADMIN'))).toBe(HOME_PATH);
    } finally {
      home.handle.permission = saved;
    }
  });
});

describe('pageCrumbsOf: h1 va yo`l (umumiy qoida)', () => {
  const adminItems = filterNavItems(getNavItems(), ctxOf('ADMIN'));
  const navPaths = new Set(getNavItems().map((i) => i.path));
  const standalone = new Set(['/notifications', '/403']);

  it('menyu sahifasining o`zi: h1 — o`z nomi, ota yo`q', () => {
    for (const item of adminItems) {
      const c = pageCrumbsOf(item.path, adminItems, item.handle.title ?? null);
      expect(c.heading, item.path).toBe(item.handle.title);
      expect(c.section, item.path).toBe(item.handle.title);
      expect(c.group, item.path).toBe(item.handle.nav!.group);
    }
  });

  it('har ichki va tab-sahifa: menyuda ota, yo`l «guruh › ota › sahifa», h1 — ota nomi', () => {
    const rows = shellRows().filter((r) => !navPaths.has(r.path) && !standalone.has(r.path));
    expect(rows.length).toBeGreaterThan(30);
    for (const r of rows) {
      const path = concrete(r.path);
      const c = pageCrumbsOf(path, adminItems, r.title ?? null);
      const parentPath =
        navParentOf(path) ??
        adminItems
          .map((i) => i.path)
          .filter((p) => path.startsWith(`${p}/`))
          .sort((a, b) => b.length - a.length)[0];
      const parent = adminItems.find((i) => i.path === parentPath);
      expect(parent, r.path).toBeDefined();
      expect(c.group, r.path).toBe(parent!.handle.nav!.group);
      expect(c.section, r.path).toBe(parent!.handle.title);
      const root = navParentRootOf(path);
      expect(c.heading, r.path).toBe(
        root && NAV_PARENT_OWN_HEADING.has(root) ? routeTitleOf(root) : parent!.handle.title,
      );
    }
  });

  it.each([
    ['/control', 'control:title', 'analytics:title'],
    ['/control/alerts', 'control:title', 'analytics:title'],
    ['/control/interventions', 'control:title', 'analytics:title'],
    ['/products', 'catalog:title', 'catalog:title'],
    ['/payroll/attendance', 'staff:title', 'staff:title'],
    ['/dashboard/team', 'dashboard:title', 'dashboard:title'],
    ['/analytics/sales', 'analytics:title', 'analytics:title'],
    ['/tasks/done', 'nav:tasks', 'nav:tasks'],
    ['/orders/new', 'orders:title', 'orders:title'],
    ['/clients/x1/cars', 'nav:clients', 'nav:clients'],
    ['/settings/company', 'nav:settings', 'nav:settings'],
    ['/catalog/item/x1', 'catalog:title', 'catalog:title'],
  ])('%s — h1 %s, ota %s', (path, heading, section) => {
    const c = pageCrumbsOf(path, adminItems, 'x:title');
    expect(c).toMatchObject({ heading, section });
    // Kompyuterda h1 — ota (sahifa yo'l satrida); telefonda yo'l satri yo'q — sahifaning o'z nomi.
    expect(topbarHeadingOf(c, 'x:title', false)).toBe(heading);
    expect(topbarHeadingOf(c, 'x:title', true)).toBe('x:title');
  });

  it('telefonda `/products` h1 — «Tovar bazasi» (products:title), kompyuterda — «Katalog»', () => {
    const c = pageCrumbsOf('/products', adminItems, 'products:title');
    expect(topbarHeadingOf(c, 'products:title', false)).toBe('catalog:title');
    expect(topbarHeadingOf(c, 'products:title', true)).toBe('products:title');
    // Nomi yo'q marshrut: ikkala holatda ham `heading`.
    expect(topbarHeadingOf(c, null, true)).toBe('catalog:title');
  });

  it('ota punkt ko`rinmasa (operator, `/payroll/my`): o`z punkti, «Shaxsiy» guruhi', () => {
    const items = filterNavItems(getNavItems(), ctxOf('OPERATOR'));
    expect(pageCrumbsOf('/payroll/my', items, 'payroll:tabs.mine')).toEqual({
      group: 'personal',
      section: 'payroll:tabs.mine',
      heading: 'payroll:tabs.mine',
    });
  });

  it('mos punkt yo`q (403, bildirishnomalar): faqat sahifa nomi', () => {
    expect(pageCrumbsOf('/notifications', adminItems, 'notifications:title')).toEqual({
      group: null,
      section: null,
      heading: 'notifications:title',
    });
  });
});
