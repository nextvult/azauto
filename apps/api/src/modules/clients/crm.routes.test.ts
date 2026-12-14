import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { seedCrm } from '../../../test/crm.js';

/**
 * A.4.11: har API yo'li uchun ruxsat yo'q va noto'g'ri ma'lumot holatlari (muvaffaqiyatli holatlar
 * modul testlarida). `:id` — mavjud bo'lmagan, lekin to'g'ri formatdagi uuid.
 */
beforeEach(seedCrm);

const ID = '01900000-0000-7000-8000-000000000001';
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
interface Route {
  method: Method;
  path: string;
  /** Operatorga yopiq bo'lsa (`403`). */
  adminOnly?: boolean;
  /** `400` beradigan tana yoki so'rov. */
  invalid?: { body?: unknown; path?: string };
}

const ROUTES: Route[] = [
  { method: 'get', path: '/pipeline/stages' },
  { method: 'put', path: '/pipeline/stages', adminOnly: true, invalid: { body: { stages: [] } } },
  { method: 'get', path: '/deals/board', invalid: { path: '/deals/board?ownerId=x' } },
  {
    method: 'get',
    path: `/deals/board/stages/${ID}`,
    invalid: { path: '/deals/board/stages/abc' },
  },
  { method: 'get', path: '/deals/unsorted', invalid: { path: '/deals/unsorted?limit=0' } },
  { method: 'get', path: `/deals/${ID}`, invalid: { path: '/deals/1' } },
  { method: 'patch', path: `/deals/${ID}`, invalid: { body: { amount: 'abc', version: 0 } } },
  { method: 'patch', path: `/deals/${ID}/stage`, invalid: { body: { stageId: 'x', version: 0 } } },
  { method: 'post', path: `/deals/${ID}/win`, invalid: { body: { amount: -1, version: 0 } } },
  { method: 'post', path: `/deals/${ID}/lose`, invalid: { body: { version: 0 } } },
  { method: 'post', path: `/deals/${ID}/spam`, invalid: { body: { reason: 'X', version: 0 } } },
  { method: 'post', path: `/deals/${ID}/reopen`, invalid: { body: { reason: '', version: 0 } } },
  { method: 'post', path: `/deals/${ID}/mark-unread`, invalid: { path: '/deals/1/mark-unread' } },
  { method: 'post', path: `/deals/${ID}/accept`, invalid: { path: '/deals/1/accept' } },
  { method: 'get', path: '/clients', invalid: { path: '/clients?tab=NOPE' } },
  { method: 'get', path: '/clients/counts', invalid: { path: '/clients/counts?ownerId=1' } },
  {
    method: 'get',
    path: '/clients/export.csv',
    adminOnly: true,
    invalid: { path: '/clients/export.csv?tab=X' },
  },
  {
    method: 'get',
    path: '/clients/trash',
    adminOnly: true,
    invalid: { path: '/clients/trash?cursor=1' },
  },
  { method: 'post', path: '/clients/trash', adminOnly: true, invalid: { body: { clientIds: [] } } },
  {
    method: 'post',
    path: '/clients/assign',
    adminOnly: true,
    invalid: { body: { clientIds: [ID], ownerId: null } },
  },
  { method: 'post', path: '/clients/merge', invalid: { body: { primaryId: ID } } },
  { method: 'post', path: '/clients', invalid: { body: { name: '' } } },
  { method: 'get', path: `/clients/${ID}`, invalid: { path: '/clients/xyz' } },
  { method: 'patch', path: `/clients/${ID}`, invalid: { body: { name: 'A' } } },
  {
    method: 'post',
    path: `/clients/${ID}/restore`,
    adminOnly: true,
    invalid: { path: '/clients/1/restore' },
  },
  { method: 'post', path: `/clients/${ID}/move-segment`, invalid: { body: { to: 'X' } } },
  {
    method: 'get',
    path: `/clients/${ID}/events`,
    adminOnly: true,
    invalid: { path: '/clients/1/events' },
  },
  { method: 'put', path: `/clients/${ID}/star`, invalid: { path: '/clients/1/star' } },
  { method: 'delete', path: `/clients/${ID}/star`, invalid: { path: '/clients/1/star' } },
  { method: 'post', path: `/clients/${ID}/vehicles`, invalid: { body: { model: '', year: 1900 } } },
  { method: 'get', path: `/clients/${ID}/complaints`, invalid: { path: '/clients/1/complaints' } },
  { method: 'post', path: `/clients/${ID}/complaints`, invalid: { body: { text: '' } } },
  {
    method: 'get',
    path: `/clients/${ID}/product-requests`,
    invalid: { path: '/clients/1/product-requests' },
  },
  { method: 'post', path: `/clients/${ID}/product-requests`, invalid: { body: {} } },
  { method: 'get', path: '/vehicles/models' },
  { method: 'patch', path: `/vehicles/${ID}`, invalid: { body: { vin: 'short' } } },
  { method: 'delete', path: `/vehicles/${ID}`, invalid: { path: '/vehicles/1' } },
  { method: 'post', path: `/complaints/${ID}/resolve`, invalid: { body: { resolution: 'X' } } },
  { method: 'post', path: `/product-requests/${ID}/resolve`, invalid: { body: {} } },
  { method: 'get', path: '/custom-fields' },
  {
    method: 'put',
    path: '/custom-fields',
    adminOnly: true,
    invalid: { body: { fields: [{ name: 'A', type: 'NOPE' }] } },
  },
  { method: 'get', path: '/distribution', adminOnly: true },
  {
    method: 'put',
    path: '/distribution',
    adminOnly: true,
    invalid: { body: { mode: 'X', members: [] } },
  },
  { method: 'get', path: '/lead-sources', adminOnly: true },
  { method: 'post', path: '/lead-sources', adminOnly: true, invalid: { body: { type: 'FORM' } } },
  {
    method: 'patch',
    path: `/lead-sources/${ID}`,
    adminOnly: true,
    invalid: { body: { name: '' } },
  },
  {
    method: 'delete',
    path: `/lead-sources/${ID}`,
    adminOnly: true,
    invalid: { path: '/lead-sources/1' },
  },
];

function call(method: Method, path: string, token?: string, body?: unknown) {
  const req = api()[method](`/api/v1${path}`);
  if (token) req.set(bearer(token));
  return body === undefined ? req : req.send(body as object);
}

describe("1-modul yo'llari: autentifikatsiya, ruxsat va validatsiya (A.4.11)", () => {
  it('tokensiz → 401', async () => {
    for (const r of ROUTES) {
      const res = await call(r.method, r.path);
      expect(res.status, `${r.method} ${r.path}`).toBe(401);
    }
  });

  it("ruxsat yo'q → 403 (operator)", async () => {
    const op = await createAndLogin('OPERATOR');
    for (const r of ROUTES.filter((x) => x.adminOnly)) {
      const res = await call(r.method, r.path, op.accessToken, r.invalid?.body ?? {});
      expect(res.status, `${r.method} ${r.path}`).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  it("noto'g'ri ma'lumot → 400 VALIDATION_ERROR", async () => {
    const admin = await createAndLogin('ADMIN');
    for (const r of ROUTES.filter((x) => x.invalid)) {
      const res = await call(
        r.method,
        r.invalid!.path ?? r.path,
        admin.accessToken,
        r.invalid!.body,
      );
      expect(res.status, `${r.method} ${r.invalid!.path ?? r.path}`).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it("mavjud bo'lmagan yozuv → 404 (modul kodlari bilan)", async () => {
    const admin = await createAndLogin('ADMIN');
    expect((await call('get', `/clients/${ID}`, admin.accessToken)).body.error.code).toBe(
      'CLIENT_NOT_FOUND',
    );
    expect((await call('get', `/deals/${ID}`, admin.accessToken)).body.error.code).toBe(
      'DEAL_NOT_FOUND',
    );
    expect(
      (await call('patch', `/lead-sources/${ID}`, admin.accessToken, { name: 'A' })).body.error
        .code,
    ).toBe('LEAD_SOURCE_NOT_FOUND');
    expect((await api().get('/api/public/forms/abcdefghij')).body.error.code).toBe(
      'FORM_NOT_FOUND',
    );
  });
});
