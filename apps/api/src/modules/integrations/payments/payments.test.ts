import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv } from '../../../../test/conv.js';
import { api, bearer, createAndLogin } from '../../../../test/helpers.js';
import { fakeHttp, setMode } from '../../../../test/integrations.js';
import {
  customer,
  order,
  postOrder,
  product,
  seedSales,
  startSalesTestWorkers,
} from '../../../../test/sales.js';
import { prisma } from '../../../lib/prisma.js';
import { registerListeners } from '../../listeners.js';
import { testProviderState } from '../../sales/invoices.service.js';
import { D } from '../../sales/money.js';
import { fakeResponse } from '../core/http.js';
import { clickSign } from '../core/signature.js';
import { registerIntegrations } from '../index.js';
import { clickAuthHeader } from './click.js';
import { expirePaymeTransactions, PAYME_TIMEOUT_MS, paymeAdapter } from './payme.js';

/** 9-modul: Payme (9.17.2) va Click (9.17.3). Tashqi tarmoq yo'q. */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startSalesTestWorkers();
  registerListeners();
  registerIntegrations();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedSales();
  await seedConv();
  testProviderState.enabled = false;
});
const cleanups: Array<() => void> = [];
afterEach(() => {
  testProviderState.enabled = true;
  while (cleanups.length) cleanups.pop()!();
});

type Inv = { id: string; provider: string; paymentUrl: string; amountUzs: string; orderId: string };

async function makeInvoice(token: string, provider: 'PAYME' | 'CLICK', price = '400000') {
  const p = await product({ stock: '10', retailPrice: price });
  const clientId = await customer();
  const o = await postOrder(token, { clientId, items: [{ productId: p.id, quantity: '1' }] });
  expect(o.status).toBe(201);
  const orderId = (o.body as { id: string }).id;
  const r = await api().post(`/api/v1/orders/${orderId}/invoices`).set(bearer(token)).send({});
  expect(r.status).toBe(201);
  const inv = (r.body.invoices as Inv[]).find((i) => i.provider === provider);
  expect(inv).toBeDefined();
  return { ...inv!, orderId };
}

const invoiceRow = (id: string) => prisma.invoice.findUniqueOrThrow({ where: { id } });

// =====================================================================
// Payme
// =====================================================================

const KEY = 'payme-secret-key-123456';
const TEST_KEY = 'payme-test-key-654321';

async function connectPayme(token: string, body: Record<string, unknown> = {}) {
  const r = await api()
    .post('/api/v1/integrations/payme')
    .set(bearer(token))
    .send({ merchantId: '5e730e8e0b852a417aa49ceb', key: KEY, testMode: false, ...body });
  expect(r.status).toBe(201);
  return r.body as { id: string; webhookUrl: string };
}

const basic = (key: string, login = 'Paycom') =>
  `Basic ${Buffer.from(`${login}:${key}`).toString('base64')}`;

let rpcSeq = 0;
function rpc(id: string, method: string, params: Record<string, unknown>, key = KEY) {
  rpcSeq += 1;
  return api()
    .post(`/api/hooks/payme/${id}`)
    .set('Authorization', basic(key))
    .send({ id: rpcSeq, method, params });
}

const tiyin = (inv: Inv) => Number(D(inv.amountUzs).times(100).toFixed(0));

describe('Payme: ulash va havola (9.17.2)', () => {
  it('admin endpoint: 401 / 403 / 400 / 201; javobda kalit yo‘q', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    expect((await api().post('/api/v1/integrations/payme').send({})).status).toBe(401);
    const forbidden = await api()
      .post('/api/v1/integrations/payme')
      .set(bearer(op.accessToken))
      .send({ merchantId: 'm', key: 'k' });
    expect(forbidden.status).toBe(403);
    const bad = await api()
      .post('/api/v1/integrations/payme')
      .set(bearer(a.accessToken))
      .send({ merchantId: '' });
    expect(bad.status).toBe(400);
    const r = await api()
      .post('/api/v1/integrations/payme')
      .set(bearer(a.accessToken))
      .send({ merchantId: 'mid1', key: KEY, testKey: TEST_KEY, testMode: false });
    expect(r.status).toBe(201);
    expect(JSON.stringify(r.body)).not.toContain(KEY);
    expect(JSON.stringify(r.body)).not.toContain(TEST_KEY);
    expect(r.body).toMatchObject({
      kind: 'PAYME',
      status: 'CONNECTED',
      secrets: { key: { isSet: true } },
    });
    expect(r.body.webhookUrl).toMatch(/\/api\/hooks\/payme\/[0-9a-f-]{36}$/);
    const dup = await api()
      .post('/api/v1/integrations/payme')
      .set(bearer(a.accessToken))
      .send({ merchantId: 'mid1', key: KEY });
    expect(dup.status).toBe(409);
  });

  it("havola: checkout.paycom.uz/base64(m;ac.invoice_id;a tiyin); test rejimi; 1000 so'mdan kam → PAY_AMOUNT_TOO_SMALL", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken, { merchantId: 'MERCH' });
    const inv = await makeInvoice(a.accessToken, 'PAYME');
    expect(inv.paymentUrl.startsWith('https://checkout.paycom.uz/')).toBe(true);
    const decoded = Buffer.from(inv.paymentUrl.split('/').pop()!, 'base64').toString();
    expect(decoded).toBe(`m=MERCH;ac.invoice_id=${inv.id};a=40000000`);
    await prisma.integration.update({ where: { id: c.id }, data: { testMode: true } });
    const url = await paymeAdapter.createPaymentUrl({
      id: inv.id,
      number: 1,
      amountUzs: D('1000'),
      orderNumber: 'Z1',
    });
    expect(url.startsWith('https://checkout.test.paycom.uz/')).toBe(true);
    await expect(
      paymeAdapter.createPaymentUrl({
        id: inv.id,
        number: 1,
        amountUzs: D('999'),
        orderNumber: 'Z1',
      }),
    ).rejects.toMatchObject({ code: 'PAY_AMOUNT_TOO_SMALL' });
    const providers = await api().get('/api/v1/payment-providers').set(bearer(a.accessToken));
    expect(providers.body.items).toContainEqual({ code: 'PAYME', name: 'Payme', configured: true });
  });
});

describe('Payme JSON-RPC (rasmiy ssenariylar)', () => {
  it("avtorizatsiya: noto'g'ri kalit, sarlavhasiz, boshqa login → -32504; test kaliti faqat test rejimida", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken, { testKey: TEST_KEY });
    const inv = await makeInvoice(a.accessToken, 'PAYME');
    const params = { amount: tiyin(inv), account: { invoice_id: inv.id } };
    const wrong = await rpc(c.id, 'CheckPerformTransaction', params, 'boshqa');
    expect(wrong.status).toBe(200);
    expect(wrong.body.error.code).toBe(-32504);
    const none = await api()
      .post(`/api/hooks/payme/${c.id}`)
      .send({ id: 1, method: 'CheckPerformTransaction', params });
    expect(none.status).toBe(200);
    expect(none.body.error.code).toBe(-32504);
    const login = await api()
      .post(`/api/hooks/payme/${c.id}`)
      .set('Authorization', basic(KEY, 'Admin'))
      .send({ id: 1, method: 'CheckPerformTransaction', params });
    expect(login.body.error.code).toBe(-32504);
    expect((await rpc(c.id, 'CheckPerformTransaction', params, TEST_KEY)).body.error.code).toBe(
      -32504,
    );
    expect((await rpc(c.id, 'CheckPerformTransaction', params)).body.result).toEqual({
      allow: true,
    });
    await prisma.integration.update({ where: { id: c.id }, data: { testMode: true } });
    await prisma.$executeRaw`SELECT 1`;
    const { invalidateIntegration } = await import('../core/integrations.service.js');
    await invalidateIntegration(c.id);
    expect((await rpc(c.id, 'CheckPerformTransaction', params, TEST_KEY)).body.result).toEqual({
      allow: true,
    });
    // Noma'lum ulanish
    const unknown = await rpc(
      '0199aaaa-0000-7000-8000-000000000000',
      'CheckPerformTransaction',
      params,
    );
    expect(unknown.body.error.code).toBe(-32504);
  });

  it("CheckPerformTransaction: hisob yo'q / boshqa provayder → -31050; noto'g'ri summa → -31001", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'PAYME');
    const missing = await rpc(c.id, 'CheckPerformTransaction', {
      amount: tiyin(inv),
      account: { invoice_id: '0199aaaa-0000-7000-8000-000000000000' },
    });
    expect(missing.body.error.code).toBe(-31050);
    expect(missing.body.error.message).toHaveProperty('uz');
    const badFormat = await rpc(c.id, 'CheckPerformTransaction', {
      amount: tiyin(inv),
      account: { invoice_id: 'abc' },
    });
    expect(badFormat.body.error.code).toBe(-31050);
    const wrongAmount = await rpc(c.id, 'CheckPerformTransaction', {
      amount: tiyin(inv) - 100,
      account: { invoice_id: inv.id },
    });
    expect(wrongAmount.body.error.code).toBe(-31001);
    testProviderState.enabled = true;
    const both = await makeInvoice(a.accessToken, 'PAYME');
    const testInv = await prisma.invoice.findFirstOrThrow({
      where: { orderId: both.orderId, provider: 'TEST' },
    });
    const other = await rpc(c.id, 'CheckPerformTransaction', {
      amount: tiyin(both),
      account: { invoice_id: testInv.id },
    });
    expect(other.body.error.code).toBe(-31050);
  });

  it("noto'g'ri so'rov: noma'lum metod -32601, params yo'q -32600, buzuq JSON -32700, noma'lum tranzaksiya -31003", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken);
    expect((await rpc(c.id, 'ChangePassword', {})).body.error.code).toBe(-32601);
    const noParams = await api()
      .post(`/api/hooks/payme/${c.id}`)
      .set('Authorization', basic(KEY))
      .send({ id: 5, method: 'CheckTransaction' });
    expect(noParams.body).toMatchObject({ id: 5, error: { code: -32600 } });
    const broken = await api()
      .post(`/api/hooks/payme/${c.id}`)
      .set('Authorization', basic(KEY))
      .set('Content-Type', 'application/json')
      .send('{"id": 1, "method": ');
    expect(broken.status).toBe(200);
    expect(broken.body.error.code).toBe(-32700);
    expect((await rpc(c.id, 'PerformTransaction', { id: 'yoq' })).body.error.code).toBe(-31003);
    expect((await rpc(c.id, 'CheckTransaction', { id: 'yoq' })).body.error.code).toBe(-31003);
    expect((await rpc(c.id, 'CancelTransaction', { id: 'yoq', reason: 1 })).body.error.code).toBe(
      -31003,
    );
  });

  it("to'liq oqim: Create (takror — o'sha), ikkinchi tranzaksiya -31050, Perform (takror — o'sha), buyurtma holati o'zgarmaydi, Cancel → -2 (qaytarish)", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'PAYME');
    const before = await order(inv.orderId);
    const params = { amount: tiyin(inv), account: { invoice_id: inv.id } };
    const created = await rpc(c.id, 'CreateTransaction', {
      ...params,
      id: 'pm-1',
      time: Date.now(),
    });
    expect(created.body.result).toMatchObject({ state: 1 });
    expect(typeof created.body.result.create_time).toBe('number');
    expect((await invoiceRow(inv.id)).status).toBe('PENDING');
    const again = await rpc(c.id, 'CreateTransaction', { ...params, id: 'pm-1', time: Date.now() });
    expect(again.body.result).toEqual(created.body.result);
    const second = await rpc(c.id, 'CreateTransaction', {
      ...params,
      id: 'pm-2',
      time: Date.now(),
    });
    expect(second.body.error.code).toBe(-31050);
    expect((await rpc(c.id, 'CheckPerformTransaction', params)).body.error.code).toBe(-31050);

    const performed = await rpc(c.id, 'PerformTransaction', { id: 'pm-1' });
    expect(performed.body.result).toMatchObject({
      state: 2,
      transaction: created.body.result.transaction,
    });
    const perf2 = await rpc(c.id, 'PerformTransaction', { id: 'pm-1' });
    expect(perf2.body.result).toEqual(performed.body.result);
    const paid = await order(inv.orderId);
    expect(paid.status).toBe(before.status);
    expect(paid.acceptedUzs.toString()).toBe('400000');
    expect(
      paid.payments.filter((p) => p.source === 'ONLINE' && p.status === 'ACCEPTED'),
    ).toHaveLength(1);
    expect((await invoiceRow(inv.id)).status).toBe('PAID');
    expect((await rpc(c.id, 'CheckPerformTransaction', params)).body.error.code).toBe(-31050);
    const check = await rpc(c.id, 'CheckTransaction', { id: 'pm-1' });
    expect(check.body.result).toMatchObject({ state: 2, cancel_time: 0, reason: null });
    expect(check.body.result.perform_time).toBeGreaterThan(0);

    const cancelled = await rpc(c.id, 'CancelTransaction', { id: 'pm-1', reason: 5 });
    expect(cancelled.body.result).toMatchObject({ state: -2 });
    const cancel2 = await rpc(c.id, 'CancelTransaction', { id: 'pm-1', reason: 5 });
    expect(cancel2.body.result).toEqual(cancelled.body.result);
    expect(await invoiceRow(inv.id)).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'REFUNDED',
    });
    expect((await order(inv.orderId)).acceptedUzs.toString()).toBe('0');
    // Bekor qilingandan keyin Perform → -31008
    expect((await rpc(c.id, 'PerformTransaction', { id: 'pm-1' })).body.error.code).toBe(-31008);
    const st = await rpc(c.id, 'GetStatement', { from: 0, to: Date.now() + 1000 });
    expect(st.body.result.transactions).toHaveLength(1);
    expect(st.body.result.transactions[0]).toMatchObject({
      id: 'pm-1',
      amount: tiyin(inv),
      account: { invoice_id: inv.id },
      state: -2,
      reason: 5,
    });
  });

  it('state 1 da Cancel → -1, hisob yana NEW; yangi tranzaksiya qabul qilinadi', async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'PAYME');
    const params = { amount: tiyin(inv), account: { invoice_id: inv.id } };
    await rpc(c.id, 'CreateTransaction', { ...params, id: 'c-1', time: Date.now() });
    const cancelled = await rpc(c.id, 'CancelTransaction', { id: 'c-1', reason: 3 });
    expect(cancelled.body.result).toMatchObject({ state: -1 });
    expect(await invoiceRow(inv.id)).toMatchObject({ status: 'NEW', providerTxId: null });
    expect((await rpc(c.id, 'PerformTransaction', { id: 'c-1' })).body.error.code).toBe(-31008);
    expect(
      (await rpc(c.id, 'CreateTransaction', { ...params, id: 'c-1', time: 1 })).body.error.code,
    ).toBe(-31008);
    const next = await rpc(c.id, 'CreateTransaction', { ...params, id: 'c-2', time: Date.now() });
    expect(next.body.result.state).toBe(1);
    const check = await rpc(c.id, 'CheckTransaction', { id: 'c-1' });
    expect(check.body.result).toMatchObject({ state: -1, reason: 3, perform_time: 0 });
  });

  it('12 soat: Perform va takroriy Create → -31008 (sabab 4); soatlik ish eskirganini bekor qiladi', async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'PAYME');
    const params = { amount: tiyin(inv), account: { invoice_id: inv.id } };
    await rpc(c.id, 'CreateTransaction', { ...params, id: 't-1', time: Date.now() });
    const old = BigInt(Date.now() - PAYME_TIMEOUT_MS - 60_000);
    await prisma.paymeTransaction.update({ where: { paymeId: 't-1' }, data: { createTime: old } });
    expect((await rpc(c.id, 'PerformTransaction', { id: 't-1' })).body.error.code).toBe(-31008);
    expect(
      await prisma.paymeTransaction.findUniqueOrThrow({ where: { paymeId: 't-1' } }),
    ).toMatchObject({
      state: -1,
      reason: 4,
    });
    expect((await invoiceRow(inv.id)).status).toBe('NEW');

    await rpc(c.id, 'CreateTransaction', { ...params, id: 't-2', time: Date.now() });
    await prisma.paymeTransaction.update({ where: { paymeId: 't-2' }, data: { createTime: old } });
    expect(
      (await rpc(c.id, 'CreateTransaction', { ...params, id: 't-2', time: 1 })).body.error.code,
    ).toBe(-31008);
    expect((await invoiceRow(inv.id)).status).toBe('NEW');

    await rpc(c.id, 'CreateTransaction', { ...params, id: 't-3', time: Date.now() });
    expect(await expirePaymeTransactions()).toBe(0);
    await prisma.paymeTransaction.update({ where: { paymeId: 't-3' }, data: { createTime: old } });
    expect(await expirePaymeTransactions()).toBe(1);
    expect(
      await prisma.paymeTransaction.findUniqueOrThrow({ where: { paymeId: 't-3' } }),
    ).toMatchObject({
      state: -1,
      reason: 4,
    });
    expect(await invoiceRow(inv.id)).toMatchObject({ status: 'NEW', providerTxId: null });
  });

  it("parallel: ikki xil Create — faqat bittasi; 5 ta parallel Perform — bitta to'lov", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'PAYME');
    const params = { amount: tiyin(inv), account: { invoice_id: inv.id } };
    const rs = await Promise.all(
      ['p-a', 'p-b', 'p-c'].map((id) =>
        rpc(c.id, 'CreateTransaction', { ...params, id, time: Date.now() }),
      ),
    );
    const ok = rs.filter((r) => r.body.result);
    expect(ok).toHaveLength(1);
    expect(rs.filter((r) => r.body.error?.code === -31050)).toHaveLength(2);
    const winner = (await prisma.paymeTransaction.findFirstOrThrow({ where: { state: 1 } }))
      .paymeId;
    const perf = await Promise.all(
      Array.from({ length: 5 }, () => rpc(c.id, 'PerformTransaction', { id: winner })),
    );
    expect(perf.every((r) => r.body.result?.state === 2)).toBe(true);
    const o = await order(inv.orderId);
    expect(o.payments.filter((p) => p.source === 'ONLINE')).toHaveLength(1);
    expect(o.acceptedUzs.toString()).toBe('400000');
  });
});

describe('Payme: tekshiruvchi tuzatishlari', () => {
  it("GetStatement Payme vaqti (`time`) bo'yicha; Payme'da 12 soatdan eski yangi Create → -31008", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'PAYME');
    const params = { amount: tiyin(inv), account: { invoice_id: inv.id } };
    const stale = await rpc(c.id, 'CreateTransaction', {
      ...params,
      id: 'old-1',
      time: Date.now() - PAYME_TIMEOUT_MS - 1000,
    });
    expect(stale.body.error.code).toBe(-31008);
    expect(await prisma.paymeTransaction.count({ where: { paymeId: 'old-1' } })).toBe(0);
    expect((await invoiceRow(inv.id)).status).toBe('NEW');

    const paymeTime = Date.now() - 3 * 3600_000;
    const ok = await rpc(c.id, 'CreateTransaction', { ...params, id: 'st-1', time: paymeTime });
    expect(ok.body.result.state).toBe(1);
    const inRange = await rpc(c.id, 'GetStatement', { from: paymeTime - 1, to: paymeTime + 1 });
    expect(inRange.body.result.transactions).toHaveLength(1);
    expect(inRange.body.result.transactions[0]).toMatchObject({ id: 'st-1', time: paymeTime });
    // Bizning `create_time` oralig'i — Payme vaqti bo'yicha bu oraliqqa tushmaydi.
    const ours = ok.body.result.create_time as number;
    const out = await rpc(c.id, 'GetStatement', { from: ours - 1000, to: ours + 1000 });
    expect(out.body.result.transactions).toHaveLength(0);
  });

  it("xom so'rov WebhookInbox'ga (DONE) yoziladi; avtorizatsiyasiz so'rov yozilmaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectPayme(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'PAYME');
    const params = { amount: tiyin(inv), account: { invoice_id: inv.id } };
    await rpc(c.id, 'CheckPerformTransaction', params, 'yomon-kalit');
    expect(await prisma.webhookInbox.count({ where: { provider: 'payme' } })).toBe(0);
    await rpc(c.id, 'CreateTransaction', { ...params, id: 'ib-1', time: Date.now() });
    const rows = await prisma.webhookInbox.findMany({ where: { provider: 'payme' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ integrationId: c.id, status: 'DONE' });
    expect(rows[0]!.dedupeKey.startsWith('CreateTransaction:ib-1:')).toBe(true);
    expect(rows[0]!.payload).toMatchObject({
      request: { method: 'CreateTransaction' },
      response: { result: { state: 1 } },
    });
  });
});

// =====================================================================
// Click
// =====================================================================

const SECRET = 'click-secret-key';
const SERVICE = '12345';

async function connectClick(token: string) {
  const r = await api().post('/api/v1/integrations/click').set(bearer(token)).send({
    serviceId: SERVICE,
    merchantId: '777',
    merchantUserId: '888',
    secretKey: SECRET,
    returnUrl: 'https://shop.example.uz/thanks',
  });
  expect(r.status).toBe(201);
  return r.body as { id: string; prepareUrl: string; completeUrl: string };
}

let clickSeq = 1000;
function clickForm(o: {
  clickTransId?: string;
  invoiceId: string;
  amount: string;
  action: '0' | '1';
  prepareId?: string;
  error?: string;
  secret?: string;
}): Record<string, string> {
  const signTime = '2026-12-18 10:00:00';
  const clickTransId = o.clickTransId ?? String(++clickSeq);
  const sign = clickSign({
    clickTransId,
    serviceId: SERVICE,
    secretKey: o.secret ?? SECRET,
    merchantTransId: o.invoiceId,
    ...(o.prepareId ? { merchantPrepareId: o.prepareId } : {}),
    amount: o.amount,
    action: o.action,
    signTime,
  });
  return {
    click_trans_id: clickTransId,
    service_id: SERVICE,
    click_paydoc_id: '555',
    merchant_trans_id: o.invoiceId,
    ...(o.prepareId ? { merchant_prepare_id: o.prepareId } : {}),
    amount: o.amount,
    action: o.action,
    error: o.error ?? '0',
    error_note: 'Success',
    sign_time: signTime,
    sign_string: sign,
  };
}

const clickHook = (id: string, action: 'prepare' | 'complete', form: Record<string, string>) =>
  api().post(`/api/hooks/click/${id}/${action}`).type('form').send(form);

describe('Click (9.17.3)', () => {
  it('admin endpoint: 401 / 403 / 400 / 201; havola formati', async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    expect((await api().post('/api/v1/integrations/click').send({})).status).toBe(401);
    expect(
      (await api().post('/api/v1/integrations/click').set(bearer(op.accessToken)).send({})).status,
    ).toBe(403);
    const bad = await api()
      .post('/api/v1/integrations/click')
      .set(bearer(a.accessToken))
      .send({ serviceId: 'abc', merchantId: '1', merchantUserId: '1', secretKey: 'x' });
    expect(bad.status).toBe(400);
    const c = await connectClick(a.accessToken);
    expect(c.prepareUrl).toMatch(/\/api\/hooks\/click\/[0-9a-f-]{36}\/prepare$/);
    expect(JSON.stringify(c)).not.toContain(SECRET);
    const inv = await makeInvoice(a.accessToken, 'CLICK');
    const u = new URL(inv.paymentUrl);
    expect(u.origin + u.pathname).toBe('https://my.click.uz/services/pay');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      service_id: SERVICE,
      merchant_id: '777',
      amount: '400000.00',
      transaction_param: inv.id,
      return_url: 'https://shop.example.uz/thanks',
    });
  });

  it("imzo: to'g'ri / noto'g'ri (-1) / yo'q (-8); hisob yo'q -5; summa -2; action -3", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectClick(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'CLICK');
    const wrong = await clickHook(
      c.id,
      'prepare',
      clickForm({ invoiceId: inv.id, amount: '400000', action: '0', secret: 'boshqa' }),
    );
    expect(wrong.status).toBe(200);
    expect(wrong.body.error).toBe(-1);
    const noSign = clickForm({ invoiceId: inv.id, amount: '400000', action: '0' });
    delete noSign.sign_string;
    expect((await clickHook(c.id, 'prepare', noSign)).body.error).toBe(-8);
    const tampered = clickForm({ invoiceId: inv.id, amount: '400000', action: '0' });
    tampered.amount = '1000';
    expect((await clickHook(c.id, 'prepare', tampered)).body.error).toBe(-1);
    expect(
      (
        await clickHook(
          c.id,
          'prepare',
          clickForm({
            invoiceId: '0199aaaa-0000-7000-8000-000000000000',
            amount: '400000',
            action: '0',
          }),
        )
      ).body.error,
    ).toBe(-5);
    expect(
      (
        await clickHook(
          c.id,
          'prepare',
          clickForm({ invoiceId: inv.id, amount: '399000', action: '0' }),
        )
      ).body.error,
    ).toBe(-2);
    expect(
      (
        await clickHook(
          c.id,
          'prepare',
          clickForm({ invoiceId: inv.id, amount: '400000', action: '1' }),
        )
      ).body.error,
    ).toBe(-3);
    expect((await invoiceRow(inv.id)).status).toBe('NEW');
    const ok = await clickHook(
      c.id,
      'prepare',
      clickForm({ invoiceId: inv.id, amount: '400000.00', action: '0' }),
    );
    expect(ok.body).toMatchObject({ error: 0, merchant_trans_id: inv.id });
    expect(typeof ok.body.merchant_prepare_id).toBe('number');
  });

  it("prepare → complete: PAID; takroriy prepare/complete; noto'g'ri prepareId -6; to'langan hisob -4", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectClick(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'CLICK');
    const before = await order(inv.orderId);
    const prep = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'ct-1', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    expect(prep.body.error).toBe(0);
    const prepareId = String(prep.body.merchant_prepare_id);
    const again = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'ct-1', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    expect(again.body.merchant_prepare_id).toBe(prep.body.merchant_prepare_id);
    expect((await invoiceRow(inv.id)).status).toBe('PENDING');
    const badPrep = await clickHook(
      c.id,
      'complete',
      clickForm({
        clickTransId: 'ct-1',
        invoiceId: inv.id,
        amount: '400000',
        action: '1',
        prepareId: '999999',
      }),
    );
    expect(badPrep.body.error).toBe(-6);
    const done = await clickHook(
      c.id,
      'complete',
      clickForm({
        clickTransId: 'ct-1',
        invoiceId: inv.id,
        amount: '400000',
        action: '1',
        prepareId,
      }),
    );
    expect(done.body).toMatchObject({
      error: 0,
      click_trans_id: 'ct-1',
      merchant_trans_id: inv.id,
      merchant_confirm_id: Number(prepareId),
    });
    expect((await invoiceRow(inv.id)).status).toBe('PAID');
    const o = await order(inv.orderId);
    expect(o.status).toBe(before.status);
    expect(o.acceptedUzs.toString()).toBe('400000');
    const dupComplete = await clickHook(
      c.id,
      'complete',
      clickForm({
        clickTransId: 'ct-1',
        invoiceId: inv.id,
        amount: '400000',
        action: '1',
        prepareId,
      }),
    );
    expect(dupComplete.body.error).toBe(-4);
    const newPrep = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'ct-2', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    expect(newPrep.body.error).toBe(-4);
    expect((await order(inv.orderId)).payments.filter((p) => p.source === 'ONLINE')).toHaveLength(
      1,
    );
  });

  it('complete error<0 → -9 va hisob NEW; bekor qilingan hisob → -9; yangi urinish eskisini almashtiradi', async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectClick(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'CLICK');
    const p1 = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'e-1', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    const cancelled = await clickHook(
      c.id,
      'complete',
      clickForm({
        clickTransId: 'e-1',
        invoiceId: inv.id,
        amount: '400000',
        action: '1',
        prepareId: String(p1.body.merchant_prepare_id),
        error: '-5017',
      }),
    );
    expect(cancelled.body.error).toBe(-9);
    expect(await invoiceRow(inv.id)).toMatchObject({ status: 'NEW', providerTxId: null });
    expect(
      (await prisma.clickTransaction.findUniqueOrThrow({ where: { clickTransId: 'e-1' } })).status,
    ).toBe('CANCELLED');
    // Yakunlanmagan urinish ustidan yangi urinish
    const p2 = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'e-2', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    expect(p2.body.error).toBe(0);
    const p3 = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'e-3', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    expect(p3.body.error).toBe(0);
    const late = await clickHook(
      c.id,
      'complete',
      clickForm({
        clickTransId: 'e-2',
        invoiceId: inv.id,
        amount: '400000',
        action: '1',
        prepareId: String(p2.body.merchant_prepare_id),
      }),
    );
    expect(late.body.error).toBe(-9);
    expect((await invoiceRow(inv.id)).providerTxId).toBe('e-3');
    // Hisob bekor qilinsa → -9
    await prisma.invoice.update({
      where: { id: inv.id },
      data: { status: 'CANCELLED', providerTxId: null },
    });
    const inv2 = await makeInvoice(a.accessToken, 'CLICK');
    await prisma.invoice.update({ where: { id: inv2.id }, data: { status: 'CANCELLED' } });
    expect(
      (
        await clickHook(
          c.id,
          'prepare',
          clickForm({ invoiceId: inv2.id, amount: '400000', action: '0' }),
        )
      ).body.error,
    ).toBe(-9);
  });

  it("qaytarish: sandbox'da tarmoqqa chiqmaydi (SandboxOutbox), live'da Auth sarlavhasi; xato → 502; topilmasa 404; 401/403", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    const c = await connectClick(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'CLICK');
    const p = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'r-1', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    await clickHook(
      c.id,
      'complete',
      clickForm({
        clickTransId: 'r-1',
        invoiceId: inv.id,
        amount: '400000',
        action: '1',
        prepareId: String(p.body.merchant_prepare_id),
      }),
    );
    const url = '/api/v1/integrations/click/payments/r-1/reversal';
    expect((await api().post(url)).status).toBe(401);
    expect((await api().post(url).set(bearer(op.accessToken))).status).toBe(403);
    expect(
      (
        await api()
          .post('/api/v1/integrations/click/payments/yoq/reversal')
          .set(bearer(a.accessToken))
      ).status,
    ).toBe(404);

    // Live: Click xato qaytaradi → 502, hech narsa o'zgarmaydi
    const http = fakeHttp(() => fakeResponse(200, { error_code: -5, error_note: 'fail' }));
    cleanups.push(http.restore);
    const failed = await api().post(url).set(bearer(a.accessToken));
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe('PAY_REVERSAL_FAILED');
    expect(http.calls).toHaveLength(1);
    const call = http.calls[0]!;
    expect(call.method).toBe('DELETE');
    expect(call.url).toBe(`https://api.click.uz/v2/merchant/payment/reversal/${SERVICE}/r-1`);
    const [uid, digest, ts] = call.headers!.Auth!.split(':');
    expect(uid).toBe('888');
    expect(call.headers!.Auth).toBe(clickAuthHeader('888', SECRET, Number(ts)));
    expect(digest).toMatch(/^[0-9a-f]{40}$/);
    expect((await invoiceRow(inv.id)).status).toBe('PAID');
    http.restore();

    // Sandbox: tashqi chaqiruv yo'q
    const quiet = fakeHttp(() => fakeResponse(200, { error_code: 0 }), { forceLive: false });
    cleanups.push(quiet.restore);
    const ok = await api().post(url).set(bearer(a.accessToken));
    expect(ok.status).toBe(200);
    expect(quiet.calls).toHaveLength(0);
    expect(await prisma.sandboxOutbox.count({ where: { channel: 'CLICK' } })).toBe(1);
    expect(await invoiceRow(inv.id)).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'REFUNDED',
    });
    expect((await order(inv.orderId)).acceptedUzs.toString()).toBe('0');
    const twice = await api().post(url).set(bearer(a.accessToken));
    expect(twice.status).toBe(502);
  });

  it("live qaytarish muvaffaqiyatli (error_code 0) → REFUNDED; oxirgi to'lovlar ro'yxati (401/403/200)", async () => {
    const restoreMode = setMode('sandbox');
    cleanups.push(restoreMode);
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    const c = await connectClick(a.accessToken);
    const pay = await connectPayme(a.accessToken);
    testProviderState.enabled = false;
    const inv = await makeInvoice(a.accessToken, 'CLICK');
    const payInv = await prisma.invoice.findFirstOrThrow({
      where: { orderId: inv.orderId, provider: 'PAYME' },
    });
    await rpc(pay.id, 'CreateTransaction', {
      id: 'rp-1',
      time: Date.now(),
      amount: 40_000_000,
      account: { invoice_id: payInv.id },
    });
    const p = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'ok-1', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    await clickHook(
      c.id,
      'complete',
      clickForm({
        clickTransId: 'ok-1',
        invoiceId: inv.id,
        amount: '400000',
        action: '1',
        prepareId: String(p.body.merchant_prepare_id),
      }),
    );
    const http = fakeHttp(() => fakeResponse(200, { error_code: 0, payment_id: 1 }));
    cleanups.push(http.restore);
    const ok = await api()
      .post('/api/v1/integrations/click/payments/ok-1/reversal')
      .set(bearer(a.accessToken));
    expect(ok.status).toBe(200);
    expect(await invoiceRow(inv.id)).toMatchObject({
      status: 'CANCELLED',
      cancelReason: 'REFUNDED',
    });
    expect(await prisma.auditLog.count({ where: { action: 'payment.reversal' } })).toBe(1);

    const url = '/api/v1/integrations/payments/recent?limit=15';
    expect((await api().get(url)).status).toBe(401);
    expect((await api().get(url).set(bearer(op.accessToken))).status).toBe(403);
    expect(
      (await api().get('/api/v1/integrations/payments/recent?limit=0').set(bearer(a.accessToken)))
        .status,
    ).toBe(400);
    const recent = await api().get(url).set(bearer(a.accessToken));
    expect(recent.status).toBe(200);
    expect(recent.body.items).toHaveLength(2);
    expect(recent.body.items).toContainEqual(
      expect.objectContaining({
        provider: 'CLICK',
        externalId: 'ok-1',
        status: 'CANCELLED',
        amountUzs: '400000.00',
      }),
    );
    expect(recent.body.items).toContainEqual(
      expect.objectContaining({
        provider: 'PAYME',
        externalId: 'rp-1',
        status: 'PENDING',
        invoiceId: payInv.id,
      }),
    );
  });
});

describe('Click: tekshiruvchi tuzatishlari', () => {
  it("complete paytida hisob bekor qilingan → -9 va urinish CANCELLED; imzoli so'rov inbox'da", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectClick(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'CLICK');
    await clickHook(
      c.id,
      'prepare',
      clickForm({ invoiceId: inv.id, amount: '400000', action: '0', secret: 'boshqa' }),
    );
    expect(await prisma.webhookInbox.count({ where: { provider: 'click' } })).toBe(0);
    const p = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'x-1', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    expect(p.body.error).toBe(0);
    await prisma.invoice.update({ where: { id: inv.id }, data: { status: 'CANCELLED' } });
    const done = await clickHook(
      c.id,
      'complete',
      clickForm({
        clickTransId: 'x-1',
        invoiceId: inv.id,
        amount: '400000',
        action: '1',
        prepareId: String(p.body.merchant_prepare_id),
      }),
    );
    expect(done.body.error).toBe(-9);
    expect(
      (await prisma.clickTransaction.findUniqueOrThrow({ where: { clickTransId: 'x-1' } })).status,
    ).toBe('CANCELLED');
    const rows = await prisma.webhookInbox.findMany({
      where: { provider: 'click' },
      orderBy: { receivedAt: 'asc' },
    });
    expect(rows.map((r) => r.dedupeKey.split(':').slice(0, 2).join(':'))).toEqual([
      'prepare:x-1',
      'complete:x-1',
    ]);
    expect(rows[1]!.payload).toMatchObject({ response: { error: -9 } });
  });

  it("parallel qaytarish: Click'ga bitta so'rov, bitta muvaffaqiyat", async () => {
    const a = await createAndLogin('ADMIN');
    const c = await connectClick(a.accessToken);
    const inv = await makeInvoice(a.accessToken, 'CLICK');
    const p = await clickHook(
      c.id,
      'prepare',
      clickForm({ clickTransId: 'pr-1', invoiceId: inv.id, amount: '400000', action: '0' }),
    );
    await clickHook(
      c.id,
      'complete',
      clickForm({
        clickTransId: 'pr-1',
        invoiceId: inv.id,
        amount: '400000',
        action: '1',
        prepareId: String(p.body.merchant_prepare_id),
      }),
    );
    const http = fakeHttp(async () => {
      await new Promise((r) => setTimeout(r, 150));
      return fakeResponse(200, { error_code: 0 });
    });
    cleanups.push(http.restore);
    const url = '/api/v1/integrations/click/payments/pr-1/reversal';
    const rs = await Promise.all([1, 2, 3].map(() => api().post(url).set(bearer(a.accessToken))));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect(http.calls).toHaveLength(1);
    expect((await invoiceRow(inv.id)).status).toBe('CANCELLED');
  });
});
