import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin, type LoggedIn } from '../../../test/helpers.js';
import { seedSales, settings } from '../../../test/sales.js';

/**
 * 8-modul: do'kon xodim yo'llari uchun ruxsat (401/403) va validatsiya (400) jadvali (8.6, 8.10).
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

describe("8-modul (do'kon) yo'llari: 401 / 403 / 400", () => {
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
