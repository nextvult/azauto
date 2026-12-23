import {
  orderCountsResponse,
  orderListResponse,
  orderPreviewResponse,
  orderViewSchema,
  productSearchResponse,
} from '@azauto/shared';
import type { Worker } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import {
  customer,
  order,
  postOrder,
  product,
  rate,
  seedSales,
  settings,
  startSalesTestWorkers,
  stockOf,
} from '../../../test/sales.js';
import { prisma } from '../../lib/prisma.js';

/** 4-modul: dona buyurtma — yaratish, berish, bekor qilish, ro'yxat (4.8, 4.24). */

let workers: Worker[] = [];
let wh = '';
beforeAll(() => {
  workers = startSalesTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  wh = (await seedSales()).warehouseId;
});

async function admin() {
  return createAndLogin('ADMIN');
}

describe('Javob sxemalari (F.3.2): backend javobi shared sxema bilan mos', () => {
  it("buyurtma oynasi, ro'yxat, hisoblagich, preview va tovar qidiruvi", async () => {
    const a = await admin();
    const p = await product({ stock: '5', retailPrice: '150000' });
    const clientId = await customer();
    const items = [{ productId: p.id, quantity: '2' }];
    const created = await postOrder(a.accessToken, { clientId, items });
    expect(created.status).toBe(201);
    const one = await api().get(`/api/v1/orders/${created.body.id}`).set(bearer(a.accessToken));
    orderViewSchema.parse(one.body);
    const list = await api().get('/api/v1/orders?tab=ALL').set(bearer(a.accessToken));
    expect(orderListResponse.parse(list.body).items.length).toBeGreaterThan(0);
    const counts = await api().get('/api/v1/orders/counts').set(bearer(a.accessToken));
    orderCountsResponse.parse(counts.body);
    const pv = await api()
      .post('/api/v1/orders/preview')
      .set(bearer(a.accessToken))
      .send({ clientId, items });
    expect(orderPreviewResponse.parse(pv.body).paymentState).toBe('FULL');
    const found = await api().get('/api/v1/products?limit=5').set(bearer(a.accessToken));
    expect(productSearchResponse.parse(found.body).items.length).toBeGreaterThan(0);
  });
});

describe('Dona buyurtma yaratish (4.8.1)', () => {
  it('telefonsiz mijozga dona buyurtma → 400 ORDER_CLIENT_NO_PHONE', async () => {
    const a = await admin();
    const p = await product({ stock: '5' });
    const clientId = await customer({ phone: false });
    const res = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ORDER_CLIENT_NO_PHONE');
  });

  it("to'lov berilmasa CASH = totalUzs; 0 → ORDER_PAYMENT_REQUIRED; ko'p → EXCEEDS; firmasiz → FIRM_REQUIRED", async () => {
    const a = await admin();
    const p = await product({ stock: '5', retailPrice: '150000' });
    const clientId = await customer();
    const items = [{ productId: p.id, quantity: '2' }];
    const ok = await postOrder(a.accessToken, { clientId, items });
    expect(ok.status).toBe(201);
    expect(ok.body.payments).toHaveLength(1);
    expect(ok.body.payments[0]).toMatchObject({
      method: 'CASH',
      amountUzs: '300000.00',
      status: 'PLANNED',
    });
    expect(ok.body.totals).toMatchObject({
      totalUzs: '300000.00',
      paidUzs: '300000.00',
      discountUzs: '0.00',
    });

    const zero = await postOrder(a.accessToken, {
      clientId,
      items,
      payments: [{ method: 'CASH', amount: '0' }],
    });
    expect(zero.status).toBe(400);
    expect(zero.body.error.code).toBe('ORDER_PAYMENT_REQUIRED');
    const many = await postOrder(a.accessToken, {
      clientId,
      items,
      payments: [{ method: 'CASH', amount: '300001' }],
    });
    expect(many.status).toBe(400);
    expect(many.body.error.code).toBe('ORDER_PAYMENT_EXCEEDS_TOTAL');
    await settings({ 'orders.paymentFirms': [{ code: 'ALIF', name: 'Alif' }] });
    const firm = await postOrder(a.accessToken, {
      clientId,
      items,
      payments: [{ method: 'FIRM', amount: '1000' }],
    });
    expect(firm.status).toBe(400);
    expect(firm.body.error.code).toBe('ORDER_PAYMENT_FIRM_REQUIRED');
    const firmOk = await postOrder(a.accessToken, {
      clientId,
      items,
      payments: [{ method: 'FIRM', amount: '1000', firmCode: 'ALIF' }],
    });
    expect(firmOk.status).toBe(201);
    const dup = await postOrder(a.accessToken, {
      clientId,
      items,
      payments: [
        { method: 'CASH', amount: '1' },
        { method: 'CASH', amount: '2' },
      ],
    });
    expect(dup.status).toBe(400);
    expect(dup.body.error.code).toBe('VALIDATION_ERROR');
    const bad = await postOrder(a.accessToken, {
      clientId,
      items,
      payments: [{ method: 'NOPE', amount: '1' }],
    });
    expect(bad.body.error.code).toBe('ORDER_PAYMENT_METHOD_INVALID');
  });

  it('summa 500 000, kurs 12 500, USD 20 + CASH 200 000 → paidUzs 450 000.00, chegirma 50 000.00', async () => {
    const a = await admin();
    await rate('12500');
    const p = await product({ stock: '5', retailPrice: '500000' });
    const clientId = await customer();
    const res = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
      payments: [
        { method: 'USD', amount: '20' },
        { method: 'CASH', amount: '200000' },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.rate).toBe('12500.0000');
    expect(res.body.totals).toMatchObject({
      totalUzs: '500000.00',
      totalUsd: '40.00',
      paidUzs: '450000.00',
      discountUzs: '50000.00',
    });
    const usd = res.body.payments.find((x: { method: string }) => x.method === 'USD');
    expect(usd).toMatchObject({ currency: 'USD', amount: '20.00', amountUzs: '250000.00' });
  });

  it("yaratishda qoldiq va bron o'zgarmaydi; qoldiqdan ko'p → 409 ORDER_STOCK_INSUFFICIENT", async () => {
    const a = await admin();
    const p = await product({ stock: '3' });
    const clientId = await customer();
    const ok = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '2' }],
    });
    expect(ok.status).toBe(201);
    const s = await stockOf(p.id, wh);
    expect(s!.quantity.toString()).toBe('3');
    expect(s!.reserved.toString()).toBe('0');
    const many = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '4' }],
    });
    expect(many.status).toBe(409);
    expect(many.body.error.code).toBe('ORDER_STOCK_INSUFFICIENT');
    expect(many.body.error.details.items[0]).toMatchObject({
      productId: p.id,
      requested: '4',
      available: '3',
    });
  });

  it("bir xil productId qatorlari qo'shiladi, qator summasi r2(son × narx)", async () => {
    const a = await admin();
    const p = await product({ stock: '10', retailPrice: '33333.33' });
    const clientId = await customer();
    const res = await postOrder(a.accessToken, {
      clientId,
      items: [
        { productId: p.id, quantity: '1.5' },
        { productId: p.id, quantity: '1' },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ quantity: '2.5', lineTotalUzs: '83333.33' });
    expect(res.body.totals.totalUzs).toBe('83333.33');
  });

  it('yashirin tovar → 400 PRODUCT_HIDDEN; boshqa segment mijozi → 409', async () => {
    const a = await admin();
    const p = await product({ stock: '3', isHidden: true });
    const clientId = await customer();
    const res = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PRODUCT_HIDDEN');
    const p2 = await product({ stock: '3' });
    const w = await customer({ segment: 'WHOLESALE' });
    const mis = await postOrder(a.accessToken, {
      clientId: w,
      items: [{ productId: p2.id, quantity: '1' }],
    });
    expect(mis.status).toBe(409);
    expect(mis.body.error.code).toBe('ORDER_CLIENT_SEGMENT_MISMATCH');
  });

  it("Idempotency-Key bo'lmasa 400; parallel 5 so'rov → bitta buyurtma; tana boshqa → 409 IDEMPOTENCY_MISMATCH", async () => {
    const a = await admin();
    const p = await product({ stock: '10' });
    const clientId = await customer();
    const body = { clientId, items: [{ productId: p.id, quantity: '1' }] };
    const noKey = await api().post('/api/v1/orders').set(bearer(a.accessToken)).send(body);
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    const key = randomUUID();
    const rs = await Promise.all(
      Array.from({ length: 5 }, () => postOrder(a.accessToken, body, { key })),
    );
    expect(rs.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(rs.map((r) => (r.body as { id: string }).id)).size).toBe(1);
    expect(await prisma.order.count()).toBe(1);
    const other = await postOrder(a.accessToken, { ...body, note: 'boshqa' }, { key });
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe('IDEMPOTENCY_MISMATCH');
  });

  it("faol murojaati yo'q mijoz → yangi OPEN 1-bosqichda, amount = total; UNSORTED → OPEN", async () => {
    const a = await admin();
    const p = await product({ stock: '10', retailPrice: '120000' });
    const clientId = await customer();
    const d0 = await prisma.deal.findFirstOrThrow({ where: { clientId } });
    // UNSORTED → OPEN.
    if (d0.status === 'UNSORTED') {
      const r = await postOrder(a.accessToken, {
        clientId,
        items: [{ productId: p.id, quantity: '1' }],
      });
      expect(r.status).toBe(201);
      const d = await prisma.deal.findUniqueOrThrow({ where: { id: d0.id } });
      expect(d.status).toBe('OPEN');
      expect(d.amount!.toString()).toBe('120000');
    }
    await prisma.deal.update({
      where: { id: d0.id },
      data: { status: 'LOST', closedAt: new Date() },
    });
    const r2 = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '2' }],
    });
    expect(r2.status).toBe(201);
    const fresh = await prisma.deal.findFirstOrThrow({
      where: { clientId, status: 'OPEN' },
      include: { stage: true },
    });
    expect(fresh.amount!.toString()).toBe('240000');
    expect(fresh.stage!.position).toBe(
      Math.min(
        ...(await prisma.pipelineStage.findMany({ where: { segment: 'RETAIL' } })).map(
          (s) => s.position,
        ),
      ),
    );
    expect(r2.body.dealId).toBe(fresh.id);
  });

  it("kurs keyin o'zgarsa eski buyurtmaning rate, totalUsd va narxlari o'zgarmaydi", async () => {
    const a = await admin();
    await rate('12500');
    const p = await product({ stock: '10', retailPrice: '125000' });
    const clientId = await customer();
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    await rate('13000');
    await prisma.product.update({ where: { id: p.id }, data: { retailPrice: '200000' } });
    const g = await api().get(`/api/v1/orders/${r.body.id}`).set(bearer(a.accessToken));
    expect(g.body.rate).toBe('12500.0000');
    expect(g.body.totals.totalUsd).toBe('10.00');
    expect(g.body.items[0].unitPriceUzs).toBe('125000.00');
  });

  it('preview hech narsa saqlamaydi va paymentState qaytaradi', async () => {
    const a = await admin();
    const p = await product({ stock: '1', retailPrice: '100000' });
    const clientId = await customer();
    const res = await api()
      .post('/api/v1/orders/preview')
      .set(bearer(a.accessToken))
      .send({
        clientId,
        items: [{ productId: p.id, quantity: '2' }],
        payments: [{ method: 'CASH', amount: '150000' }],
      });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      totalUzs: '200000.00',
      paidUzs: '150000.00',
      discountUzs: '50000.00',
      paymentState: 'PARTIAL',
    });
    expect(res.body.items[0].stockOk).toBe(false);
    expect(res.body.errors.map((e: { code: string }) => e.code)).toContain(
      'ORDER_STOCK_INSUFFICIENT',
    );
    expect(await prisma.order.count()).toBe(0);
  });
});

describe('«Mijozga berildi» (4.8.4)', () => {
  it('operator deliver → 403', async () => {
    const op = await createAndLogin('OPERATOR');
    const res = await api()
      .post(`/api/v1/orders/${randomUUID()}/deliver`)
      .set(bearer(op.accessToken))
      .send({ version: 0 });
    expect(res.status).toBe(403);
  });

  it('berilgandan keyin: ACCEPTED, qoldiq kamaygan, SALE, murojaat WON, purchasesCount +1', async () => {
    const a = await admin();
    const p = await product({ stock: '5', retailPrice: '100000' });
    const clientId = await customer({ open: true });
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '2' }],
    });
    const res = await api()
      .post(`/api/v1/orders/${r.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r.body.version });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('DELIVERED');
    expect(res.body.payments.every((x: { status: string }) => x.status === 'ACCEPTED')).toBe(true);
    expect(res.body.totals.acceptedUzs).toBe('200000.00');
    expect((await stockOf(p.id, wh))!.quantity.toString()).toBe('3');
    const prod = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(prod.stockTotal.toString()).toBe('3');
    const mv = await prisma.stockMovement.findFirstOrThrow({ where: { orderId: r.body.id } });
    expect(mv).toMatchObject({ type: 'SALE' });
    expect(mv.quantityDelta.toString()).toBe('-2');
    const deal = await prisma.deal.findUniqueOrThrow({ where: { id: r.body.dealId } });
    expect(deal.status).toBe('WON');
    expect(deal.needsReply).toBe(false);
    const c = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    expect(c.purchasesCount).toBe(1);
    expect(c.purchasesSumUzs.toString()).toBe('200000');
  });

  it("ombor A'da 0, B'da 5 → A bilan 409 (byWarehouse'da B), B bilan 200", async () => {
    const a = await admin();
    const b = await prisma.warehouse.create({ data: { code: 'B', name: 'B ombor', position: 1 } });
    const p = await product({ stock: '5', warehouseId: b.id });
    const clientId = await customer();
    // Yaratishda jami qoldiq tekshiriladi (5) — o'tadi.
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '2' }],
    });
    expect(r.status).toBe(201);
    const fail = await api()
      .post(`/api/v1/orders/${r.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r.body.version });
    expect(fail.status).toBe(409);
    expect(fail.body.error.code).toBe('ORDER_STOCK_CHANGED');
    const item = fail.body.error.details.items[0];
    expect(item).toMatchObject({ productId: p.id, need: '2', free: '0' });
    expect(item.byWarehouse).toContainEqual({ warehouseId: b.id, free: '5' });
    const ok = await api()
      .post(`/api/v1/orders/${r.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r.body.version, warehouseId: b.id });
    expect(ok.status).toBe(200);
    expect((await stockOf(p.id, b.id))!.quantity.toString()).toBe('3');
  });

  it("deliver to'lovlarni almashtiradi: reja ≤ total − accepted, paidUzs > 0", async () => {
    const a = await admin();
    const p = await product({ stock: '5', retailPrice: '100000' });
    const clientId = await customer();
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const over = await api()
      .post(`/api/v1/orders/${r.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r.body.version, payments: [{ method: 'CARD', amount: '100001' }] });
    expect(over.body.error.code).toBe('ORDER_PAYMENT_EXCEEDS_TOTAL');
    const zero = await api()
      .post(`/api/v1/orders/${r.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r.body.version, payments: [] });
    expect(zero.body.error.code).toBe('ORDER_PAYMENT_REQUIRED');
    const ok = await api()
      .post(`/api/v1/orders/${r.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r.body.version, payments: [{ method: 'CARD', amount: '90000' }] });
    expect(ok.status).toBe(200);
    const live = ok.body.payments.filter((x: { status: string }) => x.status !== 'VOIDED');
    expect(live).toHaveLength(1);
    expect(live[0]).toMatchObject({ method: 'CARD', status: 'ACCEPTED' });
    expect(ok.body.totals).toMatchObject({ acceptedUzs: '90000.00', discountUzs: '10000.00' });
  });

  it("sotuvdan keyingi vazifa: gibrid, 200 kun, 14.12.2026 18:00 → 02.07.2027 10:00 Toshkent; egasi mas'ul", async () => {
    const a = await admin();
    const owner = await createUser({ role: 'OPERATOR' });
    const p = await product({ stock: '5' });
    const clientId = await customer({ ownerId: owner.id, vehicle: 'Chevrolet Malibu' });
    const v = await prisma.clientVehicle.findFirstOrThrow({ where: { clientId } });
    await prisma.clientVehicle.update({ where: { id: v.id }, data: { vehicleTypeCode: 'HYBRID' } });
    await settings({
      'vehicles.types': [
        { code: 'PETROL', name: 'Benzin', days: 100 },
        { code: 'HYBRID', name: 'Gibrid', days: 200 },
        { code: 'ELECTRIC', name: 'Elektr', days: 300 },
      ],
    });
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const { deliverOrder } = await import('./orders.lifecycle.js');
    const { vi } = await import('vitest');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T13:00:00Z')); // 18:00 Toshkent
    try {
      await deliverOrder(r.body.id, { version: r.body.version }, actorFor(a.user, 'RETAIL'));
    } finally {
      vi.useRealTimers();
    }
    const o = await order(r.body.id);
    const tasks = await prisma.task.findMany({
      where: { clientId, autoKind: 'PURCHASE_REMINDER' },
    });
    expect(tasks).toHaveLength(1);
    expect(o.postSaleTaskId).toBe(tasks[0]!.id);
    expect(tasks[0]!.dueAt.toISOString()).toBe('2027-07-02T05:00:00.000Z');
    expect(tasks[0]!.ownerId).toBe(owner.id);
  });

  it('categoryDays istisnosi — eng kichik kun; mashinasiz mijozda birinchi tur kuni', async () => {
    const a = await admin();
    const owner = await createUser({ role: 'OPERATOR' });
    const cat1 = await prisma.productCategory.create({ data: { name: 'Kolodka' } });
    const cat2 = await prisma.productCategory.create({ data: { name: 'Moy' } });
    await settings({
      'vehicles.types': [
        { code: 'PETROL', name: 'Benzin', days: 100 },
        { code: 'HYBRID', name: 'Gibrid', days: 200 },
      ],
      'orders.postSaleReminder': {
        enabled: true,
        time: '10:00',
        text: { uz: "Holatini so'rash", ru: 'Узнать' },
        categoryDays: [
          { vehicleTypeCode: 'PETROL', categoryId: cat1.id, days: 60 },
          { vehicleTypeCode: 'PETROL', categoryId: cat2.id, days: 30 },
        ],
      },
    });
    const p1 = await product({ stock: '5', categoryId: cat1.id });
    const p2 = await product({ stock: '5', categoryId: cat2.id });
    const p3 = await product({ stock: '5' });
    const c1 = await customer({ ownerId: owner.id });
    const r1 = await postOrder(a.accessToken, {
      clientId: c1,
      items: [
        { productId: p1.id, quantity: '1' },
        { productId: p2.id, quantity: '1' },
      ],
    });
    await api()
      .post(`/api/v1/orders/${r1.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r1.body.version });
    const c2 = await customer({ ownerId: owner.id });
    const r2 = await postOrder(a.accessToken, {
      clientId: c2,
      items: [{ productId: p3.id, quantity: '1' }],
    });
    await api()
      .post(`/api/v1/orders/${r2.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r2.body.version });
    const t1 = await prisma.task.findFirstOrThrow({
      where: { clientId: c1, autoKind: 'PURCHASE_REMINDER' },
    });
    const t2 = await prisma.task.findFirstOrThrow({
      where: { clientId: c2, autoKind: 'PURCHASE_REMINDER' },
    });
    const days = (t: { dueAt: Date }) => Math.round((t.dueAt.getTime() - Date.now()) / 86_400_000);
    expect(days(t1)).toBeGreaterThanOrEqual(29);
    expect(days(t1)).toBeLessThanOrEqual(31);
    expect(days(t2)).toBeGreaterThanOrEqual(99);
    expect(days(t2)).toBeLessThanOrEqual(101);
  });

  it("egasi yo'q mijoz (sotuvchi ham yo'q) → vazifa yo'q, order.post_sale_skipped", async () => {
    const { createExternal } = await import('./orders.lifecycle.js');
    const { deliverOrder } = await import('./orders.lifecycle.js');
    const a = await createUser({ role: 'ADMIN' });
    const p = await product({ stock: '5' });
    const clientId = await customer({ ownerId: null });
    const { orderId } = await createExternal({
      source: 'SHOP',
      externalKey: 'shop-1',
      clientId,
      segment: 'RETAIL',
      items: [{ productId: p.id, qty: '1', unitPriceUzs: '100000' }],
      isTest: false,
    });
    await prisma.order.update({ where: { id: orderId }, data: { paidUzs: '100000' } });
    await prisma.orderPayment.create({
      data: {
        orderId,
        method: 'CASH',
        methodName: 'Naqd',
        currency: 'UZS',
        amount: '100000',
        amountUzs: '100000',
        source: 'MANUAL',
        status: 'PLANNED',
      },
    });
    const o = await order(orderId);
    // Avtomatik egani topib bo'lmasin: faol xodim yo'q.
    await prisma.user.updateMany({ data: { isActive: false } });
    await deliverOrder(orderId, { version: o.version }, { type: 'SYSTEM' });
    expect(await prisma.task.count({ where: { clientId, autoKind: 'PURCHASE_REMINDER' } })).toBe(0);
    const ev = await prisma.clientEvent.findFirst({
      where: { clientId, type: 'order.post_sale_skipped' },
    });
    expect(ev?.data).toMatchObject({ reason: 'NO_OWNER' });
    void a;
  });
});

describe('Bekor qilish (4.8.5)', () => {
  it('DELIVERED → 409 ORDER_INVALID_STATUS', async () => {
    const a = await admin();
    const p = await product({ stock: '5' });
    const clientId = await customer();
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const d = await api()
      .post(`/api/v1/orders/${r.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r.body.version });
    const c = await api()
      .post(`/api/v1/orders/${r.body.id}/cancel`)
      .set(bearer(a.accessToken))
      .send({ reason: 'xato', version: d.body.version });
    expect(c.status).toBe(409);
    expect(c.body.error.code).toBe('ORDER_INVALID_STATUS');
  });

  it('CONFIRMED bekor qilinsa bron olinadi, ochiq hisoblar CANCELLED, PLANNED VOIDED', async () => {
    const a = await admin();
    const p = await product({ stock: '5' });
    const clientId = await customer();
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '2' }],
    });
    const { confirmExternal } = await import('./orders.lifecycle.js');
    await confirmExternal(r.body.id, { type: 'SYSTEM' });
    expect((await stockOf(p.id, wh))!.reserved.toString()).toBe('2');
    const inv = await api()
      .post(`/api/v1/orders/${r.body.id}/invoices`)
      .set(bearer(a.accessToken))
      .send({});
    expect(inv.status).toBe(201);
    const o = await order(r.body.id);
    const c = await api()
      .post(`/api/v1/orders/${r.body.id}/cancel`)
      .set(bearer(a.accessToken))
      .send({ reason: 'mijoz rad etdi', version: o.version });
    expect(c.status).toBe(200);
    expect(c.body.status).toBe('CANCELLED');
    expect((await stockOf(p.id, wh))!.reserved.toString()).toBe('0');
    expect(
      (await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).reservedTotal.toString(),
    ).toBe('0');
    const invs = await prisma.invoice.findMany({ where: { orderId: r.body.id } });
    expect(
      invs.every((i) => i.status === 'CANCELLED' && i.cancelReason === 'ORDER_CANCELLED'),
    ).toBe(true);
    expect(c.body.payments.every((x: { status: string }) => x.status === 'VOIDED')).toBe(true);
  });

  it("bekor qilingan buyurtma ALL, IN_PROGRESS, sanoq va purchasesSumUzs'ga kirmaydi", async () => {
    const a = await admin();
    const p = await product({ stock: '5' });
    const clientId = await customer();
    const r1 = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const r2 = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    await api()
      .post(`/api/v1/orders/${r2.body.id}/cancel`)
      .set(bearer(a.accessToken))
      .send({ reason: 'x', version: r2.body.version });
    const all = await api().get('/api/v1/orders?tab=ALL').set(bearer(a.accessToken));
    expect(all.body.items.map((x: { id: string }) => x.id)).toEqual([r1.body.id]);
    const ip = await api().get('/api/v1/orders?tab=IN_PROGRESS').set(bearer(a.accessToken));
    expect(ip.body.items).toHaveLength(1);
    const cancelled = await api().get('/api/v1/orders?tab=CANCELLED').set(bearer(a.accessToken));
    expect(cancelled.body.items.map((x: { id: string }) => x.id)).toEqual([r2.body.id]);
    const counts = await api().get('/api/v1/orders/counts').set(bearer(a.accessToken));
    expect(counts.body).toEqual({ all: 1, inProgress: 1, delivered: 0 });
    await api()
      .post(`/api/v1/orders/${r1.body.id}/deliver`)
      .set(bearer(a.accessToken))
      .send({ version: r1.body.version });
    const c = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
    expect(c.purchasesSumUzs.toString()).toBe('100000');
    expect(c.purchasesCount).toBe(1);
  });
});

describe("Ro'yxat va ko'rish (4.3, 4.8.7)", () => {
  it("operator faqat o'zi sotganini ko'radi, «Xaridlar»da hammasini", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const p = await product({ stock: '10' });
    const clientId = await customer();
    const r1 = await postOrder(op1.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const r2 = await postOrder(op2.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    expect(r1.status).toBe(201);
    const l1 = await api().get('/api/v1/orders').set(bearer(op1.accessToken));
    expect(l1.body.items.map((x: { id: string }) => x.id)).toEqual([r1.body.id]);
    const pur = await api()
      .get(`/api/v1/clients/${clientId}/purchases`)
      .set(bearer(op1.accessToken));
    expect(pur.status).toBe(200);
    expect(pur.body.orders.items.map((x: { id: string }) => x.id).sort()).toEqual(
      [r1.body.id, r2.body.id].sort(),
    );
    const canc = await api().get('/api/v1/orders?tab=CANCELLED').set(bearer(op1.accessToken));
    expect(canc.status).toBe(403);
    // Sotuvchi filtri operator uchun e'tiborga olinmaydi.
    const f = await api()
      .get(`/api/v1/orders?sellerId=${op2.user.id}`)
      .set(bearer(op1.accessToken));
    expect(f.body.items.map((x: { id: string }) => x.id)).toEqual([r1.body.id]);
  });

  it("summary: filtr va ruxsat bo'yicha jami, sahifalashsiz", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const p = await product({ stock: '10', retailPrice: '100000' });
    const clientId = await customer();
    for (const t of [op1, op1, op2]) {
      const r = await postOrder(t.accessToken, {
        clientId,
        items: [{ productId: p.id, quantity: '1' }],
      });
      expect(r.status).toBe(201);
    }
    const l = await api().get('/api/v1/orders?limit=1').set(bearer(op1.accessToken));
    expect(l.body.items).toHaveLength(1);
    expect(l.body.nextCursor).not.toBeNull();
    expect(l.body.summary).toEqual({ count: 2, totalUzs: '200000.00' });
    expect(orderListResponse.parse(l.body).summary.count).toBe(2);
    const adm = await admin();
    const all = await api().get('/api/v1/orders').set(bearer(adm.accessToken));
    expect(all.body.summary).toEqual({ count: 3, totalUzs: '300000.00' });
    const f = await api()
      .get(`/api/v1/orders?sellerId=${op2.user.id}`)
      .set(bearer(adm.accessToken));
    expect(f.body.summary).toEqual({ count: 1, totalUzs: '100000.00' });
    const none = await api()
      .get('/api/v1/orders?from=2000-01-01&to=2000-01-02')
      .set(bearer(adm.accessToken));
    expect(none.body.summary).toEqual({ count: 0, totalUzs: '0.00' });
  });

  it("optom menejer optom segmentidagi hammasini ko'radi, dona buyurtmani ko'rmaydi", async () => {
    const a = await admin();
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const p = await product({ stock: '10' });
    const rc = await customer();
    const wc = await customer({ segment: 'WHOLESALE' });
    const r = await postOrder(a.accessToken, {
      clientId: rc,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const w = await postOrder(
      a.accessToken,
      { clientId: wc, items: [{ productId: p.id, quantity: '1' }] },
      { segment: 'WHOLESALE' },
    );
    expect(w.status).toBe(201);
    const l = await api().get('/api/v1/orders').set(bearer(wm.accessToken));
    expect(l.body.items.map((x: { id: string }) => x.id)).toEqual([w.body.id]);
    const g = await api().get(`/api/v1/orders/${r.body.id}`).set(bearer(wm.accessToken));
    expect(g.status).toBe(404);
  });

  it("q: Z1234, z1234, 1234 bir xil; mijoz ismi bo'yicha; ro'yxat qatori", async () => {
    const a = await admin();
    const p = await product({ stock: '10', name: 'Kolodka' });
    const clientId = await customer({ name: 'Anvar Karimov' });
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '2' }],
    });
    for (const q of [`Z${r.body.number}`, `z${r.body.number}`, String(r.body.number), 'Anvar']) {
      const l = await api()
        .get(`/api/v1/orders?q=${encodeURIComponent(q)}`)
        .set(bearer(a.accessToken));
      expect(l.body.items.map((x: { id: string }) => x.id)).toEqual([r.body.id]);
    }
    const row = (await api().get('/api/v1/orders').set(bearer(a.accessToken))).body.items[0];
    expect(row).toMatchObject({
      label: `Z${r.body.number}`,
      itemsSummary: 'Kolodka ×2',
      totalUzs: '200000.00',
      discountUzs: '0.00',
      status: 'NEW',
      client: { id: clientId, name: 'Anvar Karimov' },
    });
    expect(row.payments[0]).toMatchObject({ method: 'CASH', amount: '200000.00' });
  });

  it("savatga yuborilgan mijozning buyurtmalari yo'qoladi, tiklansa qaytadi", async () => {
    const a = await admin();
    const p = await product({ stock: '10' });
    const clientId = await customer();
    await postOrder(a.accessToken, { clientId, items: [{ productId: p.id, quantity: '1' }] });
    const tr = await api()
      .post('/api/v1/clients/trash')
      .set(bearer(a.accessToken))
      .send({ clientIds: [clientId] });
    expect(tr.status).toBeLessThan(300);
    expect((await api().get('/api/v1/orders').set(bearer(a.accessToken))).body.items).toHaveLength(
      0,
    );
    const rs = await api()
      .post(`/api/v1/clients/${clientId}/restore`)
      .set(bearer(a.accessToken))
      .send({});
    expect(rs.status).toBeLessThan(300);
    expect((await api().get('/api/v1/orders').set(bearer(a.accessToken))).body.items).toHaveLength(
      1,
    );
  });

  it("tannarx (unitCostUzs) operator javobida umuman yo'q", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await admin();
    const p = await product({ stock: '10', costPrice: '50000' });
    const clientId = await customer();
    const r = await postOrder(op.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    expect('unitCostUzs' in r.body.items[0]).toBe(false);
    const g = await api().get(`/api/v1/orders/${r.body.id}`).set(bearer(a.accessToken));
    expect(g.body.items[0].unitCostUzs).toBe('50000.00');
  });

  it('PATCH faqat note va vehicleId, faqat NEW holatda', async () => {
    const a = await admin();
    const p = await product({ stock: '10' });
    const clientId = await customer();
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const ok = await api()
      .patch(`/api/v1/orders/${r.body.id}`)
      .set(bearer(a.accessToken))
      .send({ note: 'izoh', version: r.body.version });
    expect(ok.status).toBe(200);
    expect(ok.body.note).toBe('izoh');
    const stale = await api()
      .patch(`/api/v1/orders/${r.body.id}`)
      .set(bearer(a.accessToken))
      .send({ note: 'x', version: r.body.version });
    expect(stale.status).toBe(409);
    const bad = await api()
      .patch(`/api/v1/orders/${r.body.id}`)
      .set(bearer(a.accessToken))
      .send({ vehicleId: randomUUID(), version: ok.body.version });
    expect(bad.body.error.code).toBe('ORDER_VEHICLE_INVALID');
  });
});

describe("Qo'lda «Sotildi» (4.17.1)", () => {
  it("300 000 → MANUAL, DELIVERED, CASH ACCEPTED, sotuvchi = mas'ul; qayta ishlash ikkinchi buyurtma bermaydi", async () => {
    const a = await admin();
    const owner = await createUser({ role: 'OPERATOR' });
    const clientId = await customer({ ownerId: owner.id, open: true });
    const deal = await prisma.deal.findFirstOrThrow({ where: { clientId, status: 'OPEN' } });
    const res = await api()
      .post(`/api/v1/deals/${deal.id}/win`)
      .set(bearer(a.accessToken))
      .send({ amount: '300000', version: deal.version });
    expect(res.status).toBe(200);
    await waitFor(async () => (await prisma.order.count({ where: { clientId } })) === 1);
    const o = await prisma.order.findFirstOrThrow({
      where: { clientId },
      include: { payments: true },
    });
    expect(o).toMatchObject({ kind: 'MANUAL', status: 'DELIVERED', sellerId: owner.id });
    expect(o.totalUzs.toString()).toBe('300000');
    expect(o.payments).toHaveLength(1);
    expect(o.payments[0]).toMatchObject({ method: 'CASH', status: 'ACCEPTED' });
    const { createManualFromDeal } = await import('./orders.lifecycle.js');
    const d = await prisma.deal.findUniqueOrThrow({ where: { id: deal.id } });
    expect(
      await createManualFromDeal({
        dealId: deal.id,
        clientId,
        amount: '300000',
        manual: true,
        closedAt: d.closedAt!.toISOString(),
      }),
    ).toBeNull();
    expect(await prisma.order.count({ where: { clientId } })).toBe(1);
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: clientId } })).purchasesCount,
    ).toBe(1);
    await waitFor(
      async () =>
        (await prisma.task.count({ where: { clientId, autoKind: 'PURCHASE_REMINDER' } })) === 1,
    );
  });
});
