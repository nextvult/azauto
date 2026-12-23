import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedConv } from '../../../test/conv.js';
import { api, bearer, createAndLogin, waitFor } from '../../../test/helpers.js';
import {
  customer,
  order,
  postOrder,
  product,
  seedSales,
  startSalesTestWorkers,
} from '../../../test/sales.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import {
  getForPayment,
  markCancelled,
  markPaid,
  markPending,
  registerPaymentProvider,
  testProviderState,
  unregisterPaymentProvider,
} from './invoices.service.js';
import { receiptListResponse, receiptSchema } from '@azauto/shared';
import { ingestReceipt } from './receipts.service.js';

/** 4-modul: online to'lov hisoblari va to'lov cheklari (4.10, 4.11). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startSalesTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedSales();
  await seedConv();
});
const cleanups: Array<() => void> = [];
afterEach(() => {
  testProviderState.enabled = true;
  testProviderState.fail = false;
  while (cleanups.length) cleanups.pop()!();
});

async function retailOrder(token: string, price = '400000') {
  const p = await product({ stock: '10', retailPrice: price });
  const clientId = await customer();
  const r = await postOrder(token, { clientId, items: [{ productId: p.id, quantity: '1' }] });
  expect(r.status).toBe(201);
  return {
    clientId,
    order: r.body as { id: string; version: number; number: number; dealId: string },
  };
}

const invoice = (token: string, orderId: string, body: Record<string, unknown> = {}) =>
  api().post(`/api/v1/orders/${orderId}/invoices`).set(bearer(token)).send(body);

function secondProvider() {
  registerPaymentProvider({
    code: 'TEST2',
    name: 'Test 2',
    isConfigured: async () => true,
    createPaymentUrl: async (inv) => `https://pay2.test.local/${inv.id}`,
  });
  cleanups.push(() => unregisterPaymentProvider('TEST2'));
}

describe('Online hisob (4.10)', () => {
  it("provayder sozlanmagan → 409 PAYMENT_PROVIDER_NOT_CONFIGURED; 999 so'm → 400 INVOICE_AMOUNT_TOO_LOW", async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o } = await retailOrder(a.accessToken);
    const low = await invoice(a.accessToken, o.id, { amountUzs: '999' });
    expect(low.status).toBe(400);
    expect(low.body.error).toMatchObject({
      code: 'INVOICE_AMOUNT_TOO_LOW',
      details: { minUzs: '1000.00' },
    });
    testProviderState.enabled = false;
    const none = await invoice(a.accessToken, o.id);
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe('PAYMENT_PROVIDER_NOT_CONFIGURED');
    const prov = await api().get('/api/v1/payment-providers').set(bearer(a.accessToken));
    expect(prov.body.items).toContainEqual({ code: 'TEST', name: 'Test', configured: false });
  });

  it('ikki provayder, biri PAID → ikkinchisi CANCELLED (SIBLING_PAID); markPaid ikki marta → ALREADY_PAID', async () => {
    const a = await createAndLogin('ADMIN');
    secondProvider();
    const { order: o, clientId } = await retailOrder(a.accessToken);
    const r = await invoice(a.accessToken, o.id);
    expect(r.status).toBe(201);
    expect(r.body.invoices).toHaveLength(2);
    expect(r.body.invoices[0]).toMatchObject({ amountUzs: '400000.00', status: 'NEW' });
    const [first, second] = r.body.invoices as Array<{ id: string }>;
    const share = await api()
      .get(`/api/v1/orders/${o.id}/invoices/share-text`)
      .set(bearer(a.accessToken));
    expect(share.status).toBe(200);
    expect(share.body.text).toContain('Test 2: https://pay2.test.local/');
    expect(share.body.text).toContain(`Z${o.number}`);
    expect(await markPending(first!.id, { providerTxId: 'tx1' })).toEqual({ result: 'OK' });
    expect(await markPaid(first!.id, { providerTxId: 'tx1', amountUzs: '400000' })).toEqual({
      result: 'OK',
    });
    expect(await markPaid(first!.id, { providerTxId: 'tx1', amountUzs: '400000' })).toEqual({
      result: 'ALREADY_PAID',
    });
    const sib = await prisma.invoice.findUniqueOrThrow({ where: { id: second!.id } });
    expect(sib).toMatchObject({ status: 'CANCELLED', cancelReason: 'SIBLING_PAID' });
    const fresh = await order(o.id);
    expect(fresh.acceptedUzs.toString()).toBe('400000');
    expect(fresh.payments.filter((p) => p.source === 'ONLINE')).toHaveLength(1);
    expect(await prisma.clientEvent.count({ where: { clientId, type: 'invoice.paid' } })).toBe(1);
    const list = await api().get(`/api/v1/invoices?status=PAID`).set(bearer(a.accessToken));
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([first!.id]);
  });

  it("summa mos emas → INVOICE_AMOUNT_MISMATCH, hech narsa o'zgarmaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o } = await retailOrder(a.accessToken);
    const r = await invoice(a.accessToken, o.id);
    const id = r.body.invoices[0].id as string;
    await expect(markPaid(id, { providerTxId: 'x', amountUzs: '399999' })).rejects.toMatchObject({
      code: 'INVOICE_AMOUNT_MISMATCH',
    });
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id } })).status).toBe('NEW');
    expect((await order(o.id)).acceptedUzs.toString()).toBe('0');
  });

  it('400 000 buyurtma, CASH 400 000 reja, 150 000 online → CASH 250 000; berishda acceptedUzs 400 000', async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o } = await retailOrder(a.accessToken);
    const r = await invoice(a.accessToken, o.id, { amountUzs: '150000' });
    await markPaid(r.body.invoices[0].id, { providerTxId: 't', amountUzs: '150000' });
    const mid = await order(o.id);
    const cash = mid.payments.find((p) => p.method === 'CASH')!;
    expect(cash.amountUzs.toString()).toBe('250000');
    expect(cash.status).toBe('PLANNED');
    expect(mid.paidUzs.toString()).toBe('400000');
    const d = await api()
      .post(`/api/v1/orders/${o.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: mid.version });
    expect(d.status).toBe(200);
    expect(d.body.totals.acceptedUzs).toBe('400000.00');
  });

  it("qaytarishda online qator VOIDED, acceptedUzs kamayadi, holat o'zgarmaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o, clientId } = await retailOrder(a.accessToken);
    const r = await invoice(a.accessToken, o.id, { amountUzs: '100000' });
    const id = r.body.invoices[0].id as string;
    await markPaid(id, { providerTxId: 't', amountUzs: '100000' });
    expect((await order(o.id)).acceptedUzs.toString()).toBe('100000');
    expect(await markCancelled(id, { reason: 'REFUNDED', providerTxId: 't' })).toEqual({
      result: 'OK',
    });
    const after = await order(o.id);
    expect(after.acceptedUzs.toString()).toBe('0');
    expect(after.status).toBe('NEW');
    expect(after.payments.find((p) => p.source === 'ONLINE')!.status).toBe('VOIDED');
    expect(await prisma.clientEvent.count({ where: { clientId, type: 'invoice.refunded' } })).toBe(
      1,
    );
  });

  it('parallel ikki markPaid (bitta hisob) → acceptedUzs bir marta oshadi', async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o } = await retailOrder(a.accessToken);
    const r = await invoice(a.accessToken, o.id, { amountUzs: '50000' });
    const id = r.body.invoices[0].id as string;
    const rs = await Promise.allSettled([
      markPaid(id, { providerTxId: 'p', amountUzs: '50000' }),
      markPaid(id, { providerTxId: 'p', amountUzs: '50000' }),
    ]);
    expect(rs.map((x) => (x.status === 'fulfilled' ? x.value.result : 'ERR')).sort()).toEqual([
      'ALREADY_PAID',
      'OK',
    ]);
    expect((await order(o.id)).acceptedUzs.toString()).toBe('50000');
  });

  it('bekor qilingan buyurtmaga hisob → 409 INVOICE_ORDER_CANCELLED; adapter xatosi errors[]da', async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o } = await retailOrder(a.accessToken);
    secondProvider();
    testProviderState.fail = true;
    const part = await invoice(a.accessToken, o.id);
    expect(part.status).toBe(201);
    expect(part.body.invoices.map((i: { provider: string }) => i.provider)).toEqual(['TEST2']);
    expect(part.body.errors).toEqual([{ provider: 'TEST', code: 'PROVIDER_ERROR' }]);
    const cur = await order(o.id);
    await api()
      .post(`/api/v1/orders/${o.id}/cancel`)
      .set(bearer(a.accessToken))
      .send({ reason: 'x', version: cur.version });
    const c = await invoice(a.accessToken, o.id);
    expect(c.status).toBe(409);
    expect(c.body.error.code).toBe('INVOICE_ORDER_CANCELLED');
  });
});

describe('Cheklar (4.11)', () => {
  const ok = (amount: string) => ({ amount, currency: 'UZS' as const, isSuccessful: true });

  it('1 000 000 buyurtma: 992 000 → MATCHED (tol 10 000); 985 000 → MISMATCH', async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o, clientId } = await retailOrder(a.accessToken, '1000000');
    const r1 = await ingestReceipt({ clientId, data: ok('985000'), raw: {} });
    expect(r1).toMatchObject({ matchStatus: 'MISMATCH', orderId: null });
    const r2 = await ingestReceipt({ clientId, data: ok('992000'), raw: {} });
    expect(r2).toMatchObject({ matchStatus: 'MATCHED', orderId: o.id });
  });

  it("ro'yxat summary: filtr bilan va filtrsiz, sahifalashsiz", async () => {
    const a = await createAndLogin('ADMIN');
    const { clientId } = await retailOrder(a.accessToken, '1000000');
    await ingestReceipt({ clientId, data: ok('985000'), raw: {} });
    await ingestReceipt({ clientId, data: ok('992000'), raw: {} });
    await ingestReceipt({ clientId, data: ok('30000'), raw: {} });
    const l = await api().get('/api/v1/receipts?limit=1').set(bearer(a.accessToken));
    expect(l.body.items).toHaveLength(1);
    expect(l.body.summary).toEqual({ count: 3, totalUzs: '2007000.00' });
    expect(receiptListResponse.parse(l.body).summary.count).toBe(3);
    const m = await api().get('/api/v1/receipts?match=MATCHED').set(bearer(a.accessToken));
    expect(m.body.summary).toEqual({ count: 1, totalUzs: '992000.00' });
    const none = await api().get('/api/v1/receipts?status=CONFIRMED').set(bearer(a.accessToken));
    expect(none.body.summary).toEqual({ count: 0, totalUzs: '0.00' });
  });

  it('50 000 buyurtma, chek 49 100 → MATCHED (tol 1 000)', async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o, clientId } = await retailOrder(a.accessToken, '50000');
    expect(await ingestReceipt({ clientId, data: ok('49100'), raw: {} })).toMatchObject({
      matchStatus: 'MATCHED',
      orderId: o.id,
    });
  });

  it("ikkinchi chek avtomatik bog'lanmaydi, qo'lda bog'lash mumkin; messageId takrori — mavjud yozuv", async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o, clientId } = await retailOrder(a.accessToken, '50000');
    await ingestReceipt({ clientId, data: ok('50000'), raw: {} });
    const second = await ingestReceipt({ clientId, data: ok('50000'), raw: {} });
    expect(second.matchStatus).toBe('MISMATCH');
    const rec = await prisma.paymentReceipt.findUniqueOrThrow({ where: { id: second.receiptId } });
    const p = await api()
      .patch(`/api/v1/receipts/${second.receiptId}`)
      .set(bearer(a.accessToken))
      .send({ orderId: o.id, version: rec.version });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ orderId: o.id, matchStatus: 'MATCHED', matchedBy: 'MANUAL' });
  });

  it("buyurtmasiz mijoz cheki NO_ORDER; keyin buyurtma yaratilsa avtomatik bog'lanadi", async () => {
    const a = await createAndLogin('ADMIN');
    const clientId = await customer();
    const r = await ingestReceipt({ clientId, data: ok('200000'), raw: {} });
    expect(r.matchStatus).toBe('NO_ORDER');
    const p = await product({ stock: '2', retailPrice: '200000' });
    const o = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    await waitFor(
      async () =>
        (await prisma.paymentReceipt.findUniqueOrThrow({ where: { id: r.receiptId } })).orderId ===
        o.body.id,
    );
    const rec = await prisma.paymentReceipt.findUniqueOrThrow({ where: { id: r.receiptId } });
    expect(rec).toMatchObject({ matchStatus: 'MATCHED', matchedBy: 'AUTO' });
  });

  it("tasdiqlash receipt.confirmed hodisasini mijoz tili bilan yuboradi; acceptedUzs o'zgarmaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o, clientId } = await retailOrder(a.accessToken, '50000');
    await prisma.client.update({ where: { id: clientId }, data: { locale: 'ru' } });
    const got: Array<Record<string, unknown>> = [];
    cleanups.push(
      domainEvents.on('receipt.confirmed', (p) => void got.push(p as Record<string, unknown>)),
    );
    const r = await ingestReceipt({ clientId, data: ok('50000'), raw: {} });
    const c = await api()
      .post(`/api/v1/receipts/${r.receiptId}/confirm`)
      .set(bearer(a.accessToken))
      .send({});
    expect(c.status).toBe(200);
    expect(c.body.status).toBe('CONFIRMED');
    await waitFor(() => got.length === 1);
    expect(got[0]).toMatchObject({ receiptId: r.receiptId, clientId, locale: 'ru' });
    expect((await order(o.id)).acceptedUzs.toString()).toBe('0');
    await waitFor(
      async () => (await prisma.message.count({ where: { clientId, direction: 'OUT' } })) === 1,
    );
    const m = await prisma.message.findFirstOrThrow({ where: { clientId, direction: 'OUT' } });
    expect(m.text).toBe('Ваш платёж принят. Готовим заказ к отправке.');
    const list = await api().get('/api/v1/receipts?status=CONFIRMED').set(bearer(a.accessToken));
    expect(list.body.items.map((x: { id: string }) => x.id)).toEqual([r.receiptId]);
  });

  it('chek javobida imzolangan fayl havolasi (file.url/previewUrl/mime) va shared sxemaga mos', async () => {
    const a = await createAndLogin('ADMIN');
    const { clientId } = await retailOrder(a.accessToken, '50000');
    const f = await prisma.file.create({
      data: {
        storageKey: 'receipt-test',
        previewKey: 'receipt-test-preview',
        originalName: 'chek.jpg',
        mime: 'image/jpeg',
        sizeBytes: 10,
        sha256: 'x',
        kind: 'IMAGE',
        status: 'READY',
        purpose: 'CHAT_UPLOAD',
        clientId,
      },
    });
    const withFile = await ingestReceipt({ clientId, fileId: f.id, data: ok('50000'), raw: {} });
    const noFile = await ingestReceipt({ clientId, data: ok('777000'), raw: {} });
    const list = await api().get('/api/v1/receipts').set(bearer(a.accessToken));
    expect(list.status).toBe(200);
    const parsed = receiptListResponse.parse(list.body);
    const a1 = parsed.items.find((x) => x.id === withFile.receiptId)!;
    expect(a1.file).toMatchObject({ mime: 'image/jpeg' });
    expect(a1.file!.url).toMatch(new RegExp(`^/api/v1/files/${f.id}/content\\?t=`));
    expect(a1.file!.previewUrl).toMatch(/&v=preview$/);
    expect(parsed.items.find((x) => x.id === noFile.receiptId)!.file).toBeNull();
    // Havola bilan fayl ochiladi (imzo sessiyaga bog'langan).
    const one = await api()
      .get(`/api/v1/receipts/${withFile.receiptId}`)
      .set(bearer(a.accessToken));
    expect(receiptSchema.parse(one.body).file?.mime).toBe('image/jpeg');
  });

  it("receipt.updated: qo'lda bog'lash, tasdiqni bekor qilish va qayta solishtirishda chiqadi", async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o, clientId } = await retailOrder(a.accessToken, '50000');
    const got: Array<Record<string, unknown>> = [];
    cleanups.push(
      domainEvents.on('receipt.updated', (p) => void got.push(p as Record<string, unknown>)),
    );
    const r = await ingestReceipt({ clientId, data: ok('123000'), raw: {} });
    expect(r.matchStatus).toBe('MISMATCH');
    const rec = await prisma.paymentReceipt.findUniqueOrThrow({ where: { id: r.receiptId } });
    await api()
      .patch(`/api/v1/receipts/${r.receiptId}`)
      .set(bearer(a.accessToken))
      .send({ orderId: o.id, version: rec.version });
    expect(got).toEqual([{ receiptId: r.receiptId, clientId }]);
    await api().post(`/api/v1/receipts/${r.receiptId}/confirm`).set(bearer(a.accessToken)).send({});
    expect(got).toHaveLength(1);
    await api()
      .post(`/api/v1/receipts/${r.receiptId}/unconfirm`)
      .set(bearer(a.accessToken))
      .send({});
    expect(got).toHaveLength(2);
    // Qayta solishtirish (yangi buyurtmadan keyin, sotuv tinglovchisi): chek buyurtmaga bog'lanadi.
    const clientId2 = await customer();
    const r2 = await ingestReceipt({ clientId: clientId2, data: ok('300000'), raw: {} });
    const p = await product({ stock: '5', retailPrice: '300000' });
    const o2 = await postOrder(a.accessToken, {
      clientId: clientId2,
      items: [{ productId: p.id, quantity: '1' }],
    });
    expect(o2.status).toBe(201);
    await waitFor(() => got.some((e) => e.receiptId === r2.receiptId));
  });

  // `receipts.manage` kirish huquqi bor barcha rollarda bor: 403 rol orqali hosil bo'lmaydi.
  it("cheklar ro'yxati: tokensiz → 401; noto'g'ri filtr → 400", async () => {
    const a = await createAndLogin('ADMIN');
    expect((await api().get('/api/v1/receipts')).status).toBe(401);
    expect(
      (await api().get('/api/v1/receipts?status=NOPE').set(bearer(a.accessToken))).status,
    ).toBe(400);
  });
});

describe("Hisoblar ro'yxati va provayder servislari (4.10.3, 4.10.5)", () => {
  it("GET /invoices: boshqa segment hisobi ko'rinmaydi; status=PAID sahifalari (paidAt, id) bo'yicha — takror va yo'qotishsiz", async () => {
    const a = await createAndLogin('ADMIN');
    const paidIds: string[] = [];
    const base = Date.parse('2026-12-10T10:00:00Z');
    // Yaratilish (id) tartibi: i1 < i2 < i3. To'lov vaqti: i1 eng kech, i2 va i3 bir xil.
    const paidAts = [base + 60_000, base, base];
    for (const at of paidAts) {
      const { order: o } = await retailOrder(a.accessToken, '100000');
      const inv = (await invoice(a.accessToken, o.id)).body.invoices[0].id as string;
      await markPaid(inv, { providerTxId: `tx-${inv}`, amountUzs: '100000', paidAt: new Date(at) });
      paidIds.push(inv);
    }
    const [i1, i2, i3] = paidIds as [string, string, string];
    // Optom segmentidagi to'langan hisob dona ro'yxatida chiqmasligi kerak.
    const p = await product({ retailPrice: '100000' });
    const wsClient = await customer({ segment: 'WHOLESALE' });
    const ws = await postOrder(
      a.accessToken,
      { clientId: wsClient, items: [{ productId: p.id, quantity: '1' }] },
      { segment: 'WHOLESALE' },
    );
    const wsInv = await api()
      .post(`/api/v1/orders/${ws.body.id}/invoices`)
      .set(bearer(a.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({});
    expect(wsInv.status).toBe(201);
    await markPaid(wsInv.body.invoices[0].id, {
      providerTxId: 'tx-ws',
      amountUzs: '100000',
      paidAt: new Date(base + 30_000),
    });
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 10; page++) {
      const r: {
        status: number;
        body: { items: Array<{ id: string }>; nextCursor: string | null };
      } = await api()
        .get(`/api/v1/invoices?status=PAID&limit=1${cursor ? `&cursor=${cursor}` : ''}`)
        .set(bearer(a.accessToken));
      expect(r.status).toBe(200);
      seen.push(...r.body.items.map((x) => x.id));
      cursor = r.body.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toEqual([i1, i3, i2]);
    const all = await api().get('/api/v1/invoices').set(bearer(a.accessToken));
    expect(all.body.items.map((x: { id: string }) => x.id)).toEqual([i3, i2, i1]);
    const wsList = await api()
      .get('/api/v1/invoices?status=PAID')
      .set(bearer(a.accessToken))
      .set('X-Segment', 'WHOLESALE');
    expect(wsList.body.items.map((x: { id: string }) => x.id)).toEqual([wsInv.body.invoices[0].id]);
    const bad = await api()
      .get('/api/v1/invoices?status=PAID&cursor=nope')
      .set(bearer(a.accessToken));
    expect(bad.status).toBe(400);
  });

  it('getForPayment shakli; boshqa providerTxId bilan markPending → INVOICE_PENDING_EXISTS; bekor qilingan hisobga markPaid → INVOICE_CANCELLED', async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o } = await retailOrder(a.accessToken, '120000');
    const id = (await invoice(a.accessToken, o.id)).body.invoices[0].id as string;
    expect(await getForPayment(id)).toMatchObject({
      id,
      amountUzs: '120000.00',
      status: 'NEW',
      provider: 'TEST',
      orderNumber: `Z${o.number}`,
    });
    await expect(getForPayment('00000000-0000-7000-8000-000000000000')).rejects.toMatchObject({
      code: 'INVOICE_NOT_FOUND',
    });
    expect(await markPending(id, { providerTxId: 'p1' })).toEqual({ result: 'OK' });
    expect(await markPending(id, { providerTxId: 'p1' })).toEqual({ result: 'ALREADY_PENDING' });
    await expect(markPending(id, { providerTxId: 'p2' })).rejects.toMatchObject({
      code: 'INVOICE_PENDING_EXISTS',
    });
    expect(await markCancelled(id, { reason: 'PROVIDER_CANCELLED' })).toEqual({ result: 'OK' });
    await expect(markPaid(id, { providerTxId: 'p1', amountUzs: '120000' })).rejects.toMatchObject({
      code: 'INVOICE_CANCELLED',
    });
    expect((await order(o.id)).acceptedUzs.toString()).toBe('0');
  });
});

describe("Cheklar: qo'lda bog'langan buyurtma (4.11.3)", () => {
  it("qo'lda boshqa chek bog'langan buyurtma avtomatik nomzod emas", async () => {
    const a = await createAndLogin('ADMIN');
    const { order: o, clientId } = await retailOrder(a.accessToken, '50000');
    const first = await ingestReceipt({
      clientId,
      data: { amount: '1000', currency: 'UZS', isSuccessful: true },
      raw: {},
    });
    expect(first.matchStatus).toBe('MISMATCH');
    const rec = await prisma.paymentReceipt.findUniqueOrThrow({ where: { id: first.receiptId } });
    const p = await api()
      .patch(`/api/v1/receipts/${first.receiptId}`)
      .set(bearer(a.accessToken))
      .send({ orderId: o.id, version: rec.version });
    expect(p.body).toMatchObject({ orderId: o.id, matchedBy: 'MANUAL' });
    const second = await ingestReceipt({
      clientId,
      data: { amount: '50000', currency: 'UZS', isSuccessful: true },
      raw: {},
    });
    expect(second).toMatchObject({ matchStatus: 'MISMATCH', orderId: null });
  });
});
