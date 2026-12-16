import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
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
import { calculatePostal } from './postal.service.js';
import { cancelOrder, confirmExternal } from './orders.lifecycle.js';
import { ingestReceipt } from './receipts.service.js';

/** 4-modul: taklif, qo'shib sotish, pochta, birlashtirish va poygalar (4.12, 4.14, 4.15, 4.17, 4.24). */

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

describe('Taklif (4.12)', () => {
  it("saqlash bron yaratmaydi; order-draft narx o'zgargan qatorni priceChanged: true bilan qaytaradi", async () => {
    const op = await createAndLogin('OPERATOR');
    const p1 = await product({ stock: '5', retailPrice: '100000', name: 'Kolodka' });
    const p2 = await product({ stock: '5', retailPrice: '50000', name: 'Disk' });
    const clientId = await customer();
    const q = await api()
      .post(`/api/v1/clients/${clientId}/quotes`)
      .set(bearer(op.accessToken))
      .send({
        items: [
          { productId: p1.id, quantity: '2' },
          { productId: p2.id, quantity: '1' },
        ],
      });
    expect(q.status).toBe(201);
    expect(q.body.totalUzs).toBe('250000.00');
    expect((await stockOf(p1.id, wh))!.reserved.toString()).toBe('0');
    await prisma.product.update({ where: { id: p1.id }, data: { retailPrice: '110000' } });
    const d = await api()
      .get(`/api/v1/quotes/${q.body.id}/order-draft`)
      .set(bearer(op.accessToken));
    expect(d.status).toBe(200);
    expect(d.body.items.map((i: { priceChanged: boolean }) => i.priceChanged)).toEqual([
      true,
      false,
    ]);
    expect(d.body.items[0]).toMatchObject({
      unitPriceUzs: '110000.00',
      quotedPriceUzs: '100000.00',
    });
    const t = await api()
      .post('/api/v1/quotes/text')
      .set(bearer(op.accessToken))
      .send({ clientId, items: [{ productId: p2.id, quantity: '1' }] });
    expect(t.body.text).toContain('Disk');
    expect(t.body.text).toContain('50 000');
    const l = await api().get(`/api/v1/clients/${clientId}/quotes`).set(bearer(op.accessToken));
    expect(l.body.items).toHaveLength(1);
    // Buyurtmaga aylansa taklif bog'lanadi.
    const o = await postOrder(op.accessToken, {
      clientId,
      quoteId: q.body.id,
      items: [{ productId: p2.id, quantity: '1' }],
    });
    expect(o.status).toBe(201);
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: q.body.id } })).lastOrderId).toBe(
      o.body.id,
    );
    expect(o.body.quoteId).toBe(q.body.id);
  });

  it("boshqa operator taklifni o'chira olmaydi; muallif o'chiradi", async () => {
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const p = await product({ stock: '5' });
    const clientId = await customer();
    const q = await api()
      .post(`/api/v1/clients/${clientId}/quotes`)
      .set(bearer(op1.accessToken))
      .send({ items: [{ productId: p.id, quantity: '1' }] });
    expect(
      (await api().delete(`/api/v1/quotes/${q.body.id}`).set(bearer(op2.accessToken))).status,
    ).toBe(403);
    expect(
      (await api().delete(`/api/v1/quotes/${q.body.id}`).set(bearer(op1.accessToken))).status,
    ).toBe(204);
    expect(
      (await api().get(`/api/v1/quotes/${q.body.id}/order-draft`).set(bearer(op1.accessToken)))
        .status,
    ).toBe(404);
  });
});

describe("Qo'shib sotish (4.14)", () => {
  it("taklifdan keyin 30 kun ichida panel bo'sh; 31-kuni yana chiqadi; mashinasiz mijozda chiqmaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    const cat = await prisma.productCategory.create({ data: { name: 'Svecha' } });
    const p = await product({
      stock: '8',
      retailPrice: '30000',
      categoryId: cat.id,
      name: 'Svecha',
      fits: ['Chevrolet Cobalt'],
    });
    const put = await api()
      .put('/api/v1/cross-sell-rules')
      .set(bearer(a.accessToken))
      .send({
        items: [
          {
            name: 'Svecha',
            segment: 'RETAIL',
            offerCategoryId: cat.id,
            packQuantity: '4',
            messageTemplate: {
              uz: "{product} {qty} dona — {price} so'm",
              ru: '{product} {qty} шт — {price} сум',
            },
          },
        ],
      });
    expect(put.status).toBe(200);
    const withCar = await customer({ vehicle: 'Chevrolet Cobalt' });
    const noCar = await customer();
    const panel = await api()
      .get(`/api/v1/clients/${withCar}/cross-sell`)
      .set(bearer(op.accessToken));
    expect(panel.body).toHaveLength(1);
    expect(panel.body[0].offers[0]).toMatchObject({
      productId: p.id,
      packQuantity: '4',
      packPriceUzs: '120000.00',
    });
    expect(
      (await api().get(`/api/v1/clients/${noCar}/cross-sell`).set(bearer(op.accessToken))).body,
    ).toEqual([]);
    const offer = await api()
      .post(`/api/v1/clients/${withCar}/cross-sell/offers`)
      .set(bearer(op.accessToken))
      .send({ ruleId: panel.body[0].ruleId, productId: p.id });
    expect(offer.status).toBe(201);
    expect(offer.body.text).toBe("Svecha 4 dona — 120 000 so'm");
    expect(
      (await api().get(`/api/v1/clients/${withCar}/cross-sell`).set(bearer(op.accessToken))).body,
    ).toEqual([]);
    // Vaqt siljitiladi (token muddati o'tmasligi uchun servis to'g'ridan-to'g'ri chaqiriladi).
    const { crossSellPanel } = await import('./crosssell.service.js');
    const opActor = actorFor(op.user, 'RETAIL');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(Date.now() + 29.9 * 86_400_000));
      expect(await crossSellPanel(opActor, withCar)).toEqual([]);
      vi.setSystemTime(new Date(Date.now() + 1.2 * 86_400_000));
      expect(await crossSellPanel(opActor, withCar)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("qoidalar: operator PUT → 403; noto'g'ri tana → 400", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await createAndLogin('ADMIN');
    expect(
      (await api().put('/api/v1/cross-sell-rules').set(bearer(op.accessToken)).send({ items: [] }))
        .status,
    ).toBe(403);
    expect(
      (
        await api()
          .put('/api/v1/cross-sell-rules')
          .set(bearer(a.accessToken))
          .send({ items: [{ name: 'x' }] })
      ).status,
    ).toBe(400);
  });
});

describe('Pochta (4.15)', () => {
  const tariffs = {
    brackets: [
      { upToGrams: 1000, priceUzs: '15000' },
      { upToGrams: 3000, priceUzs: '25000' },
    ],
    extraPerKgUzs: '7000',
  };

  it('800 g → 15 000; 3000 g → 25 000; 4 200 g → 39 000; extraPerKg = null → 400 POSTAL_WEIGHT_TOO_HIGH', async () => {
    const op = await createAndLogin('OPERATOR');
    await settings({ 'postal.tariffs': tariffs });
    const calc = (w: number) =>
      api().post('/api/v1/postal/calculate').set(bearer(op.accessToken)).send({ weightGrams: w });
    expect((await calc(800)).body.priceUzs).toBe('15000.00');
    expect((await calc(3000)).body.priceUzs).toBe('25000.00');
    expect((await calc(4200)).body.priceUzs).toBe('39000.00');
    await settings({ 'postal.tariffs': { ...tariffs, extraPerKgUzs: null } });
    const high = await calc(4200);
    expect(high.status).toBe(400);
    expect(high.body.error.code).toBe('POSTAL_WEIGHT_TOO_HIGH');
    expect((await calc(0)).status).toBe(400);
    expect(calculatePostal(tariffs, 1).priceUzs).toBe('15000.00');
  });

  it('optom menejer postal/calculate → 403', async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const r = await api()
      .post('/api/v1/postal/calculate')
      .set(bearer(wm.accessToken))
      .send({ weightGrams: 800 });
    expect(r.status).toBe(403);
  });
});

describe('Birlashtirish (4.17.4)', () => {
  it("ikkinchi kartaning buyurtma, taklif va cheklari asosiyga o'tadi; purchasesCount yig'indiga teng", async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ stock: '10', retailPrice: '100000' });
    const c1 = await customer({ name: 'Asosiy' });
    const c2 = await customer({ name: 'Ikkinchi' });
    for (const c of [c1, c2]) {
      const o = await postOrder(a.accessToken, {
        clientId: c,
        items: [{ productId: p.id, quantity: '1' }],
      });
      await api()
        .post(`/api/v1/orders/${o.body.id}/deliver`)
        .set(bearer(a.accessToken))
        .send({ version: o.body.version });
    }
    await api()
      .post(`/api/v1/clients/${c2}/quotes`)
      .set(bearer(a.accessToken))
      .send({ items: [{ productId: p.id, quantity: '1' }] });
    await ingestReceipt({
      clientId: c2,
      data: { amount: '1', currency: 'UZS', isSuccessful: true },
      raw: {},
    });
    const m = await api()
      .post('/api/v1/clients/merge')
      .set(bearer(a.accessToken))
      .send({ primaryId: c1, secondaryId: c2 });
    expect(m.status).toBeLessThan(300);
    expect(await prisma.order.count({ where: { clientId: c1 } })).toBe(2);
    expect(await prisma.quote.count({ where: { clientId: c1 } })).toBe(1);
    expect(await prisma.paymentReceipt.count({ where: { clientId: c1 } })).toBe(1);
    const c = await prisma.client.findUniqueOrThrow({ where: { id: c1 } });
    expect(c.purchasesCount).toBe(2);
    expect(c.purchasesSumUzs.toString()).toBe('200000');
    const deals = new Set(
      (await prisma.order.findMany({ where: { clientId: c1 } })).flatMap((o) =>
        o.dealId ? [o.dealId] : [],
      ),
    );
    const owned = await prisma.deal.findMany({ where: { id: { in: [...deals] } } });
    expect(owned.every((d) => d.clientId === c1)).toBe(true);
  });
});

describe('Poygalar (4.24)', () => {
  it('qoldiq 1, ikkita buyurtma parallel berilsa — biri 200, ikkinchisi 409 ORDER_STOCK_CHANGED; qoldiq 0', async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ stock: '1' });
    const [c1, c2] = [await customer(), await customer()];
    const o1 = await postOrder(a.accessToken, {
      clientId: c1,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const o2 = await postOrder(a.accessToken, {
      clientId: c2,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const rs = await Promise.all(
      [o1, o2].map((o) =>
        api()
          .post(`/api/v1/orders/${o.body.id}/deliver`)
          .set(bearer(a.accessToken))
          .send({ version: o.body.version }),
      ),
    );
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409)!.body.error.code).toBe('ORDER_STOCK_CHANGED');
    const s = await stockOf(p.id, wh);
    expect(s!.quantity.toString()).toBe('0');
    expect(
      (await prisma.product.findUniqueOrThrow({ where: { id: p.id } })).stockTotal.toString(),
    ).toBe('0');
  });

  it('ikki admin bir vaqtda «Mijozga berildi» → biri 200, ikkinchisi 409; vazifa bitta', async () => {
    const a1 = await createAndLogin('ADMIN');
    const a2 = await createAndLogin('ADMIN');
    const p = await product({ stock: '5' });
    const clientId = await customer({ ownerId: a1.user.id });
    const o = await postOrder(a1.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const rs = await Promise.all(
      [a1, a2].map((a) =>
        api()
          .post(`/api/v1/orders/${o.body.id}/deliver`)
          .set(bearer(a.accessToken))
          .send({ version: o.body.version }),
      ),
    );
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(['CONFLICT', 'ORDER_INVALID_STATUS']).toContain(
      rs.find((r) => r.status === 409)!.body.error.code,
    );
    expect((await stockOf(p.id, wh))!.quantity.toString()).toBe('4');
    expect(await prisma.task.count({ where: { clientId, autoKind: 'PURCHASE_REMINDER' } })).toBe(1);
  });

  it("nasiyaga parallel to'lovlar: bitta versiya bilan faqat bittasi o'tadi; qarzdan oshmaydi", async () => {
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const p = await product({ retailPrice: '300000' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const o = await postOrder(wm.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    const pay = (amount: string, version: number) =>
      api()
        .post(`/api/v1/orders/${o.body.id}/payments`)
        .set(bearer(wm.accessToken))
        .send({ method: 'CASH', amount, version });
    const rs = await Promise.all(Array.from({ length: 4 }, () => pay('200000', o.body.version)));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    const cur = await order(o.body.id);
    expect(cur.acceptedUzs.toString()).toBe('200000');
    const over = await pay('100001', cur.version);
    expect(over.body.error.code).toBe('ORDER_PAYMENT_EXCEEDS_TOTAL');
    // Versiyasiz servis darajasida ham DB trigger oxirgi himoya.
    await expect(
      prisma.orderPayment.create({
        data: {
          orderId: o.body.id,
          method: 'CASH',
          methodName: 'Naqd',
          currency: 'UZS',
          amount: '100001',
          amountUzs: '100001',
          source: 'MANUAL',
          status: 'ACCEPTED',
        },
      }),
    ).rejects.toThrow(/ORDER_PAYMENT_EXCEEDS_TOTAL/);
  });

  it('tasdiqlash (CONFIRMED) va bekor qilish parallel — bron izchil', async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ stock: '5' });
    const admin = actorFor(a.user, 'RETAIL');
    for (let i = 0; i < 5; i++) {
      const clientId = await customer();
      const o = await postOrder(a.accessToken, {
        clientId,
        items: [{ productId: p.id, quantity: '2' }],
      });
      const rs = await Promise.allSettled([
        confirmExternal(o.body.id, { type: 'SYSTEM' }),
        cancelOrder(o.body.id, { reason: 'x' }, admin),
      ]);
      expect(rs[1].status).toBe('fulfilled');
      const f = await order(o.body.id);
      expect(f.status).toBe('CANCELLED');
      const s = await stockOf(p.id, wh);
      expect(s!.reserved.toString()).toBe('0');
    }
  });

  it("kurs o'zgarishi va buyurtma yaratish parallel — buyurtma bitta izchil kursni oladi", async () => {
    const a = await createAndLogin('ADMIN');
    await rate('12500');
    const p = await product({ stock: '50', retailPrice: '125000' });
    const clientId = await customer();
    const admin = actorFor(a.user, 'RETAIL');
    const { setRate } = await import('./fx.service.js');
    const [, ...orders] = await Promise.all([
      setRate({ rate: '13000', source: 'MANUAL' }, admin),
      ...Array.from({ length: 5 }, () =>
        postOrder(a.accessToken, { clientId, items: [{ productId: p.id, quantity: '1' }] }),
      ),
    ]);
    for (const r of orders) {
      expect(r.status).toBe(201);
      expect(['12500.0000', '13000.0000']).toContain(r.body.rate);
      const expected = r.body.rate === '12500.0000' ? '10.00' : '9.62';
      expect(r.body.totals.totalUsd).toBe(expected);
    }
    const after = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    expect(after.body.rate).toBe('13000.0000');
  });
});
