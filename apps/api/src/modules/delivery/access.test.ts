import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin, type LoggedIn } from '../../../test/helpers.js';
import { seedSales, settings } from '../../../test/sales.js';

/**
 * 8-modul: hamma yo'l uchun ruxsat (401/403) va validatsiya (400) jadvali (8.13, 8.17).
 * `forbiddenForOperator` — operator rolida yo'q ruxsat. Ruxsat validatsiyadan oldin tekshiriladi.
 */

const X = '00000000-0000-7000-8000-000000000000';
type Row = {
  m: 'get' | 'post' | 'put' | 'patch' | 'delete';
  p: string;
  /** Operatorda yo'q ruxsat → 403. */
  op403: boolean;
  /** Admin uchun 400 beradigan so'rov (yo'l yoki tana). `null` — kirish ma'lumoti yo'q. */
  bad: { p?: string; body?: unknown } | null;
};

const ROWS: Row[] = [
  { m: 'get', p: '/api/v1/delivery/zones', op403: false, bad: null },
  { m: 'put', p: '/api/v1/delivery/zones', op403: true, bad: { body: { zones: 'x' } } },
  {
    m: 'get',
    p: '/api/v1/deliveries/draft',
    op403: false,
    bad: { p: '/api/v1/deliveries/draft?orderId=bad' },
  },
  { m: 'get', p: '/api/v1/deliveries', op403: false, bad: { p: '/api/v1/deliveries?status=NOPE' } },
  { m: 'post', p: '/api/v1/deliveries', op403: false, bad: { body: { courierId: 'x' } } },
  { m: 'get', p: `/api/v1/deliveries/${X}`, op403: false, bad: { p: '/api/v1/deliveries/%20' } },
  { m: 'post', p: `/api/v1/deliveries/${X}/cancel`, op403: false, bad: { body: { version: 'x' } } },
  { m: 'post', p: `/api/v1/deliveries/${X}/close`, op403: true, bad: { body: { result: 'NOPE' } } },
  { m: 'patch', p: `/api/v1/deliveries/${X}`, op403: true, bad: { body: { version: 'x' } } },
  { m: 'get', p: '/api/v1/couriers/overview', op403: false, bad: null },
  {
    m: 'get',
    p: `/api/v1/couriers/${X}/cash`,
    op403: false,
    bad: { p: '/api/v1/couriers/bad/cash' },
  },
  {
    m: 'post',
    p: `/api/v1/couriers/${X}/cash-handovers`,
    op403: true,
    bad: { body: { amountUzs: '-5' } },
  },
  {
    m: 'delete',
    p: `/api/v1/cash-handovers/${X}`,
    op403: true,
    bad: { p: '/api/v1/cash-handovers/bad' },
  },
  { m: 'get', p: '/api/v1/master-services', op403: false, bad: null },
  { m: 'put', p: '/api/v1/master-services', op403: true, bad: { body: { items: 'x' } } },
  { m: 'get', p: '/api/v1/masters/overview', op403: true, bad: null },
  {
    m: 'get',
    p: '/api/v1/master-works',
    op403: true,
    bad: { p: '/api/v1/master-works?masterId=bad' },
  },
  { m: 'post', p: '/api/v1/master-works', op403: true, bad: { body: { masterId: 'x' } } },
  {
    m: 'post',
    p: `/api/v1/master-works/${X}/approve`,
    op403: true,
    bad: { p: '/api/v1/master-works/bad/approve' },
  },
  {
    m: 'delete',
    p: `/api/v1/master-works/${X}`,
    op403: true,
    bad: { p: '/api/v1/master-works/bad' },
  },
  { m: 'get', p: '/api/v1/catalog/code-types', op403: false, bad: null },
  { m: 'put', p: '/api/v1/catalog/code-types', op403: true, bad: { body: { types: [] } } },
  {
    m: 'get',
    p: '/api/v1/catalog/search?q=d1660',
    op403: false,
    bad: { p: '/api/v1/catalog/search' },
  },
  {
    m: 'get',
    p: '/api/v1/catalog/rows?kind=CARD',
    op403: false,
    bad: { p: '/api/v1/catalog/rows?kind=NOPE' },
  },
  { m: 'get', p: '/api/v1/catalog/oe?source=CARD', op403: false, bad: { p: '/api/v1/catalog/oe' } },
  { m: 'get', p: '/api/v1/catalog/stats', op403: false, bad: null },
  {
    m: 'get',
    p: '/api/v1/catalog/brands',
    op403: false,
    bad: { p: `/api/v1/catalog/brands?q=${'x'.repeat(300)}` },
  },
  {
    m: 'get',
    p: '/api/v1/catalog/vehicle-suggestions',
    op403: false,
    bad: { p: `/api/v1/catalog/vehicle-suggestions?q=${'x'.repeat(300)}` },
  },
  { m: 'get', p: '/api/v1/catalog/positions', op403: false, bad: null },
  { m: 'post', p: '/api/v1/catalog/client-text', op403: false, bad: { body: { kind: 'NOPE' } } },
  { m: 'post', p: '/api/v1/catalog/cards', op403: false, bad: { body: { codes: 'x' } } },
  {
    m: 'get',
    p: `/api/v1/catalog/cards/${X}`,
    op403: false,
    bad: { p: '/api/v1/catalog/cards/bad' },
  },
  { m: 'patch', p: `/api/v1/catalog/cards/${X}`, op403: false, bad: { body: { note: 'x' } } },
  {
    m: 'delete',
    p: `/api/v1/catalog/cards/${X}`,
    op403: true,
    bad: { p: '/api/v1/catalog/cards/bad' },
  },
  { m: 'post', p: '/api/v1/catalog/oe-links', op403: false, bad: { body: { oeValue: '' } } },
  {
    m: 'delete',
    p: `/api/v1/catalog/oe-links/${X}`,
    op403: true,
    bad: { p: '/api/v1/catalog/oe-links/bad' },
  },
  { m: 'post', p: '/api/v1/catalog/factory/import', op403: true, bad: { body: {} } },
  {
    m: 'get',
    p: `/api/v1/catalog/factory/import/${X}`,
    op403: true,
    bad: { p: '/api/v1/catalog/factory/import/bad' },
  },
  { m: 'post', p: '/api/v1/catalog/factory/drawings', op403: true, bad: { body: {} } },
  {
    m: 'get',
    p: `/api/v1/catalog/factory/${X}`,
    op403: false,
    bad: { p: '/api/v1/catalog/factory/bad' },
  },
  { m: 'post', p: '/api/v1/catalog/images', op403: false, bad: { body: {} } },
  { m: 'post', p: '/api/v1/catalog/ai-extract', op403: false, bad: { body: { text: '' } } },
  {
    m: 'get',
    p: '/api/v1/shop/admin/orders',
    op403: false,
    bad: { p: '/api/v1/shop/admin/orders?status=NOPE' },
  },
  {
    m: 'get',
    p: `/api/v1/shop/admin/orders/${X}`,
    op403: false,
    bad: { p: '/api/v1/shop/admin/orders/bad' },
  },
  {
    m: 'patch',
    p: `/api/v1/shop/admin/orders/${X}/status`,
    op403: false,
    bad: { body: { status: 'NOPE' } },
  },
  { m: 'get', p: '/api/v1/shop/admin/banners', op403: true, bad: null },
  { m: 'post', p: '/api/v1/shop/admin/banners', op403: true, bad: { body: { imageFileId: 'x' } } },
  { m: 'post', p: '/api/v1/shop/admin/banners/image', op403: true, bad: { body: {} } },
  {
    m: 'patch',
    p: `/api/v1/shop/admin/banners/${X}`,
    op403: true,
    bad: { body: { position: -1 } },
  },
  {
    m: 'delete',
    p: `/api/v1/shop/admin/banners/${X}`,
    op403: true,
    bad: { p: '/api/v1/shop/admin/banners/bad' },
  },
  {
    m: 'get',
    p: `/api/v1/clients/${X}/shop-account`,
    op403: true,
    bad: { p: '/api/v1/clients/bad/shop-account' },
  },
  { m: 'put', p: `/api/v1/clients/${X}/shop-account`, op403: true, bad: { body: { login: '' } } },
  {
    m: 'delete',
    p: `/api/v1/clients/${X}/shop-account`,
    op403: true,
    bad: { p: '/api/v1/clients/bad/shop-account' },
  },
];

let admin: LoggedIn;
let op: LoggedIn;
beforeEach(async () => {
  await seedSales();
  await settings({ 'shop.enabled': true });
  admin = await createAndLogin('ADMIN');
  op = await createAndLogin('OPERATOR');
});

const call = (r: Row, path: string, token?: string, body: unknown = {}) => {
  const req = api()[r.m](path);
  if (token) req.set(bearer(token));
  return r.m === 'get' || r.m === 'delete' ? req : req.send(body as object);
};

describe("8-modul yo'llari: 401 / 403 / 400", () => {
  it.each(ROWS.map((r) => [`${r.m.toUpperCase()} ${r.p}`, r] as const))('%s', async (_n, r) => {
    expect((await call(r, r.p)).status).toBe(401);
    if (r.op403) {
      // Ruxsat yo'q — noto'g'ri tana bilan ham 403 (ruxsat validatsiyadan oldin).
      const f = await call(r, r.bad?.p ?? r.p, op.accessToken, r.bad?.body ?? {});
      expect(f.status).toBe(403);
    }
    if (r.bad) {
      const b = await call(r, r.bad.p ?? r.p, admin.accessToken, r.bad.body ?? {});
      expect(b.status, JSON.stringify(b.body)).toBe(400);
    }
  });
});
