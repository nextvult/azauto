import type { Worker } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { seedSales, startSalesTestWorkers } from '../../../test/sales.js';

/**
 * 4-modul: har yo'l uchun ruxsat (403) va tekshiruv (400) — ruxsat validatsiyadan oldin.
 * `products.read`, `orders.create`, `invoices.create`, `receipts.manage`, `priceLists.create` kirish
 * huquqi bor barcha rollarda bor: bu yo'llarda 403 rol orqali hosil bo'lmaydi, tokensiz 401 tekshiriladi.
 */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startSalesTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedSales();
});

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const X = randomUUID();

function call(method: Method, path: string, token: string | null, body?: unknown) {
  let r = api()[method](`/api/v1${path}`);
  if (token) r = r.set(bearer(token));
  return body === undefined ? r : r.send(body as object);
}

/** [usul, yo'l, ruxsati yo'q rol | null, 400 beradigan so'rov]. */
const CASES: Array<{
  m: Method;
  path: string;
  deny: 'OPERATOR' | 'WHOLESALE_MANAGER' | null;
  /** `null` — yo'lda kirish ma'lumoti yo'q (400 hosil bo'lmaydi). */
  bad: { path?: string; body?: unknown } | null;
}> = [
  { m: 'get', path: '/products', deny: null, bad: { path: '/products?limit=0' } },
  {
    m: 'get',
    path: '/products/facets',
    deny: null,
    bad: { path: '/products/facets?categoryId=x' },
  },
  { m: 'get', path: '/products/vehicle-tree', deny: null, bad: null },
  { m: 'get', path: `/products/${X}`, deny: null, bad: { path: '/products/not-uuid' } },
  {
    m: 'get',
    path: `/products/${X}/chat-text`,
    deny: null,
    bad: { path: `/products/${X}/chat-text?clientId=x` },
  },
  { m: 'post', path: '/products', deny: 'OPERATOR', bad: { body: { code: '' } } },
  { m: 'patch', path: `/products/${X}`, deny: 'OPERATOR', bad: { body: { name: '' } } },
  { m: 'delete', path: `/products/${X}`, deny: 'OPERATOR', bad: { path: '/products/x' } },
  {
    m: 'put',
    path: `/products/${X}/stock`,
    deny: 'OPERATOR',
    bad: { body: { items: [{ warehouseId: X, quantity: '-1' }] } },
  },
  { m: 'get', path: '/brands', deny: null, bad: null },
  { m: 'post', path: '/brands', deny: 'WHOLESALE_MANAGER', bad: { body: {} } },
  { m: 'patch', path: `/brands/${X}`, deny: 'OPERATOR', bad: { body: { name: '' } } },
  { m: 'get', path: '/product-categories', deny: null, bad: null },
  { m: 'put', path: '/product-categories', deny: 'OPERATOR', bad: { body: { items: 'x' } } },
  { m: 'get', path: '/warehouses', deny: null, bad: null },
  { m: 'put', path: '/warehouses', deny: 'OPERATOR', bad: { body: { items: [] } } },
  { m: 'get', path: '/exchange-rates/current', deny: null, bad: null },
  {
    m: 'get',
    path: '/exchange-rates',
    deny: 'OPERATOR',
    bad: { path: '/exchange-rates?limit=1000' },
  },
  { m: 'post', path: '/exchange-rates', deny: 'WHOLESALE_MANAGER', bad: { body: { rate: 'abc' } } },
  { m: 'post', path: '/orders/preview', deny: null, bad: { body: { items: [] } } },
  { m: 'get', path: '/orders', deny: null, bad: { path: '/orders?tab=NOPE' } },
  { m: 'get', path: '/orders/counts', deny: null, bad: { path: '/orders/counts?from=x' } },
  { m: 'post', path: '/orders/wholesale/parse-list', deny: null, bad: { body: { clientId: X } } },
  {
    m: 'get',
    path: '/orders/wholesale/board',
    deny: null,
    bad: { path: '/orders/wholesale/board?includePaid=x' },
  },
  {
    m: 'get',
    path: '/orders/wholesale/board/READY',
    deny: null,
    bad: { path: '/orders/wholesale/board/NOPE' },
  },
  { m: 'get', path: `/orders/${X}`, deny: null, bad: { path: '/orders/x' } },
  { m: 'patch', path: `/orders/${X}`, deny: null, bad: { body: { note: 'x' } } },
  { m: 'post', path: `/orders/${X}/deliver`, deny: 'OPERATOR', bad: { body: {} } },
  {
    m: 'post',
    path: `/orders/${X}/cancel`,
    deny: 'WHOLESALE_MANAGER',
    bad: { body: { version: 0 } },
  },
  {
    m: 'post',
    path: `/orders/${X}/wholesale-stage`,
    deny: null,
    bad: { body: { direction: 'UP', version: 0 } },
  },
  {
    m: 'get',
    path: `/orders/${X}/ready-message`,
    deny: null,
    bad: { path: '/orders/x/ready-message' },
  },
  {
    m: 'post',
    path: `/orders/${X}/payments`,
    deny: 'OPERATOR',
    bad: { body: { method: 'CASH', amount: '-5', version: 0 } },
  },
  {
    m: 'post',
    path: `/orders/${X}/payments/${X}/void`,
    deny: 'OPERATOR',
    bad: { path: `/orders/${X}/payments/x/void` },
  },
  { m: 'post', path: `/orders/${X}/invoices`, deny: null, bad: { body: { amountUzs: 'x' } } },
  { m: 'get', path: `/orders/${X}/invoices`, deny: null, bad: { path: '/orders/x/invoices' } },
  {
    m: 'get',
    path: `/orders/${X}/invoices/share-text`,
    deny: null,
    bad: { path: `/orders/${X}/invoices/share-text?groupId=x` },
  },
  { m: 'get', path: '/invoices', deny: 'OPERATOR', bad: { path: '/invoices?status=NOPE' } },
  { m: 'get', path: '/payment-providers', deny: null, bad: null },
  { m: 'get', path: '/receipts', deny: null, bad: { path: '/receipts?status=NOPE' } },
  { m: 'get', path: `/receipts/${X}`, deny: null, bad: { path: '/receipts/x' } },
  { m: 'patch', path: `/receipts/${X}`, deny: null, bad: { body: { orderId: 'x', version: 0 } } },
  { m: 'post', path: `/receipts/${X}/confirm`, deny: null, bad: { path: '/receipts/x/confirm' } },
  {
    m: 'post',
    path: `/receipts/${X}/unconfirm`,
    deny: null,
    bad: { path: '/receipts/x/unconfirm' },
  },
  { m: 'post', path: '/quotes/text', deny: null, bad: { body: { clientId: X, items: [] } } },
  { m: 'delete', path: `/quotes/${X}`, deny: null, bad: { path: '/quotes/x' } },
  {
    m: 'get',
    path: `/quotes/${X}/order-draft`,
    deny: null,
    bad: { path: '/quotes/x/order-draft' },
  },
  { m: 'get', path: '/price-lists/uploaded', deny: null, bad: null },
  { m: 'get', path: `/price-lists/${X}`, deny: null, bad: { path: '/price-lists/x' } },
  {
    m: 'get',
    path: `/price-lists/${X}/download`,
    deny: null,
    bad: { path: '/price-lists/x/download' },
  },
  { m: 'get', path: '/cross-sell-rules', deny: null, bad: null },
  { m: 'put', path: '/cross-sell-rules', deny: 'OPERATOR', bad: { body: { items: [{}] } } },
  {
    m: 'post',
    path: '/postal/calculate',
    deny: 'WHOLESALE_MANAGER',
    bad: { body: { weightGrams: -1 } },
  },
  {
    m: 'get',
    path: `/clients/${X}/purchases`,
    deny: null,
    bad: { path: `/clients/${X}/purchases?limit=0` },
  },
  { m: 'post', path: `/clients/${X}/quotes`, deny: null, bad: { body: { items: [] } } },
  { m: 'get', path: `/clients/${X}/quotes`, deny: null, bad: { path: '/clients/x/quotes' } },
  {
    m: 'post',
    path: `/clients/${X}/price-lists/count`,
    deny: null,
    bad: { body: { format: 'DOC' } },
  },
  {
    m: 'post',
    path: `/clients/${X}/price-lists`,
    deny: null,
    bad: { body: { inStockOnly: 'ha' } },
  },
  {
    m: 'get',
    path: `/clients/${X}/price-lists`,
    deny: null,
    bad: { path: '/clients/x/price-lists' },
  },
  {
    m: 'get',
    path: `/clients/${X}/cross-sell`,
    deny: null,
    bad: { path: '/clients/x/cross-sell' },
  },
  {
    m: 'post',
    path: `/clients/${X}/cross-sell/offers`,
    deny: null,
    bad: { body: { ruleId: 'x' } },
  },
];

describe("Ruxsat va tekshiruv (har yo'l)", () => {
  it('ruxsatsiz rol → 403 (validatsiyadan oldin); tokensiz → 401', async () => {
    const op = await createAndLogin('OPERATOR');
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const tokens = { OPERATOR: op.accessToken, WHOLESALE_MANAGER: wm.accessToken };
    const wrong: string[] = [];
    for (const c of CASES) {
      const anon = await call(
        c.m,
        c.path,
        null,
        c.m === 'get' || c.m === 'delete' ? undefined : {},
      );
      if (anon.status !== 401) wrong.push(`${c.m} ${c.path} tokensiz ${anon.status}`);
      if (!c.deny) continue;
      // Noto'g'ri tana bilan ham 403 (ruxsat validatsiyadan oldin).
      const r = await call(c.m, c.bad?.path ?? c.path, tokens[c.deny], c.bad?.body);
      if (r.status !== 403) wrong.push(`${c.m} ${c.path} ${c.deny} ${r.status}`);
    }
    expect(wrong).toEqual([]);
  });

  it("noto'g'ri so'rov → 400 VALIDATION_ERROR", async () => {
    const a = await createAndLogin('ADMIN');
    const wrong: string[] = [];
    for (const c of CASES) {
      if (!c.bad) continue;
      const r = await call(
        c.m,
        c.bad.path ?? c.path,
        a.accessToken,
        c.bad.body ?? (c.m === 'get' || c.m === 'delete' ? undefined : {}),
      );
      if (r.status !== 400 || r.body.error?.code !== 'VALIDATION_ERROR') {
        wrong.push(`${c.m} ${c.bad.path ?? c.path} ${r.status} ${r.body.error?.code ?? ''}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('prays yuklash (multipart): operator → 403; faylsiz → 400', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/price-lists/uploaded')
      .set(bearer(op.accessToken))
      .attach('file', Buffer.from('x'), 'p.pdf');
    expect(r.status).toBe(403);
    const b = await api()
      .post('/api/v1/price-lists/uploaded')
      .set(bearer(a.accessToken))
      .field('segment', 'RETAIL');
    expect(b.status).toBe(400);
  });
});
