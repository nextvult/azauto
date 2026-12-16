import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { actorFor } from '../../../test/actor.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import {
  adminActor,
  customer,
  order,
  postOrder,
  product,
  rate,
  seedSales,
  startSalesTestWorkers,
  stockOf,
} from '../../../test/sales.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { getPrintable, registerPrintable } from '../../lib/registries.js';
import { zonedTimeToUtc } from '../../lib/time.js';
import { getCompanyTimezone } from '../settings/settings.service.js';
import { confirmExternal, createExternal } from './orders.lifecycle.js';
import { processPriceListJob } from './pricelists.service.js';
import { createProduct, updateProduct, upsertFromExternal } from './products.service.js';
import {
  clientBalances,
  fx,
  getClientBalance,
  getReconciliation,
  orders,
  products,
  warehouses,
} from './sales.contract.js';

/**
 * 4-modul: boshqa modullar uchun servislar (S.3.5) va mustaqil tekshiruvdan keyingi tuzatishlar:
 * tashqi buyurtma, 1C sinxroni, tovar kodi bandligi, prays ishi, chop etish registri.
 */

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
const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

const deliver = (token: string, id: string, version: number) =>
  api().post(`/api/v1/orders/${id}/deliver`).set(bearer(token)).send({ version });

describe('S.3.5 nomlari', () => {
  it("to'plamlar mavjud funksiyalarga ishora qiladi", () => {
    expect(Object.keys(orders).sort()).toEqual(
      [
        'cancel',
        'confirmExternal',
        'createExternal',
        'findByNumber',
        'getDeliveryContext',
        'payrollLines',
        'salesDayStats',
      ].sort(),
    );
    expect(orders.createExternal).toBe(createExternal);
    expect(orders.confirmExternal).toBe(confirmExternal);
    expect(products.upsertFromExternal).toBe(upsertFromExternal);
    expect(typeof clientBalances.upsertExternal).toBe('function');
    expect(typeof warehouses.ensure).toBe('function');
    expect(Object.keys(fx).sort()).toEqual(['getCurrentRate', 'getRateAt', 'setRate']);
  });
});

describe('orders.salesDayStats (S.3.5, 6-modul)', () => {
  it('kun kompaniya vaqt zonasida; bekor qilingan, isTest va boshqa segment kirmaydi; sellerIds filtri', async () => {
    const s1 = await createAndLogin('ADMIN');
    const s2 = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '100000', stock: '100' });
    const clientId = await customer();
    const mk = async (token: string, qty: string) =>
      (await postOrder(token, { clientId, items: [{ productId: p.id, quantity: qty }] })).body as {
        id: string;
        version: number;
      };
    const a1 = await mk(s1.accessToken, '1');
    const a2 = await mk(s1.accessToken, '2');
    const cancelled = await mk(s1.accessToken, '5');
    const b1 = await mk(s2.accessToken, '3');
    const early = await mk(s2.accessToken, '7');
    await api()
      .post(`/api/v1/orders/${cancelled.id}/cancel`)
      .set(bearer(s1.accessToken))
      .send({ reason: 'x', version: cancelled.version });
    const testOrder = await createExternal(
      {
        source: 'SHOP',
        externalKey: 'shop-test-1',
        clientId,
        segment: 'RETAIL',
        items: [{ productId: p.id, qty: '1', unitPriceUzs: '100000' }],
        isTest: true,
      },
      actorFor(s1.user, 'RETAIL'),
    );
    const wsClient = await customer({ segment: 'WHOLESALE' });
    await postOrder(
      s1.accessToken,
      { clientId: wsClient, items: [{ productId: p.id, quantity: '1' }] },
      { segment: 'WHOLESALE' },
    );
    const tz = await getCompanyTimezone();
    const dayStart = zonedTimeToUtc('2026-12-15', '00:00', tz);
    const inside = new Date(dayStart.getTime() + 30 * 60_000);
    const before = new Date(dayStart.getTime() - 30 * 60_000);
    await prisma.order.updateMany({
      where: { id: { in: [a1.id, a2.id, cancelled.id, b1.id, testOrder.orderId] } },
      data: { createdAt: inside },
    });
    await prisma.order.updateMany({
      where: { segment: 'WHOLESALE' },
      data: { createdAt: inside },
    });
    await prisma.order.update({ where: { id: early.id }, data: { createdAt: before } });
    const r = await orders.salesDayStats({ segment: 'RETAIL', date: '2026-12-15' });
    const by = new Map(r.bySeller.map((x) => [x.sellerId, x]));
    expect(r.bySeller).toHaveLength(2);
    expect(by.get(s1.user.id)).toEqual({ sellerId: s1.user.id, count: 2, sumUzs: '300000.00' });
    expect(by.get(s2.user.id)).toEqual({ sellerId: s2.user.id, count: 1, sumUzs: '300000.00' });
    const only = await orders.salesDayStats({
      segment: 'RETAIL',
      date: inside,
      sellerIds: [s2.user.id],
    });
    expect(only.bySeller).toEqual([{ sellerId: s2.user.id, count: 1, sumUzs: '300000.00' }]);
    const prev = await orders.salesDayStats({ segment: 'RETAIL', date: '2026-12-14' });
    expect(prev.bySeller).toEqual([{ sellerId: s2.user.id, count: 1, sumUzs: '700000.00' }]);
    const ws = await orders.salesDayStats({ segment: 'WHOLESALE', date: '2026-12-15' });
    expect(ws.bySeller).toEqual([{ sellerId: s1.user.id, count: 1, sumUzs: '100000.00' }]);
  });
});

describe('orders.payrollLines (4.17.4, S.3.5)', () => {
  it('faqat CONFIRMED va DELIVERED; NEW, CANCELLED va isTest kirmaydi; qatorlar brend bilan', async () => {
    const s = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '200000', stock: '10', brandName: 'trw' });
    const clientId = await customer();
    const mk = async () =>
      (
        await postOrder(s.accessToken, {
          clientId,
          items: [{ productId: p.id, quantity: '2' }],
          payments: [{ method: 'CASH', amount: '300000' }],
        })
      ).body as { id: string; version: number };
    const delivered = await mk();
    expect((await deliver(s.accessToken, delivered.id, delivered.version)).status).toBe(200);
    const confirmed = await mk();
    await confirmExternal(confirmed.id, SYSTEM_ACTOR);
    await mk(); // NEW — kirmaydi
    const cancelled = await mk();
    await api()
      .post(`/api/v1/orders/${cancelled.id}/cancel`)
      .set(bearer(s.accessToken))
      .send({ reason: 'x', version: cancelled.version });
    const t = await createExternal(
      {
        source: 'SHOP',
        externalKey: 'pay-test',
        clientId,
        segment: 'RETAIL',
        items: [{ productId: p.id, qty: '1', unitPriceUzs: '200000' }],
        isTest: true,
      },
      actorFor(s.user, 'RETAIL'),
    );
    await confirmExternal(t.orderId, SYSTEM_ACTOR);
    const lines = await orders.payrollLines({
      sellerIds: [s.user.id],
      from: new Date(Date.now() - 3_600_000),
      to: new Date(Date.now() + 3_600_000),
    });
    expect(lines.map((l) => l.orderId)).toEqual([delivered.id, confirmed.id]);
    expect(lines[0]).toMatchObject({
      sellerId: s.user.id,
      status: 'DELIVERED',
      totalUzs: '400000.00',
      paidUzs: '300000.00',
      acceptedUzs: '300000.00',
      paidRatio: '0.75',
      lines: [
        {
          brandId: p.brandId,
          brandName: 'TRW',
          quantity: '2',
          unitPriceUzs: '200000.00',
          lineTotalUzs: '400000.00',
        },
      ],
    });
    expect(lines[1]).toMatchObject({ status: 'CONFIRMED', acceptedUzs: '0.00', paidRatio: '0' });
    expect(
      await orders.payrollLines({
        sellerIds: [],
        from: new Date(0),
        to: new Date(Date.now() + 3_600_000),
      }),
    ).toEqual([]);
  });
});

describe('orders.getDeliveryContext (4.17.5)', () => {
  it('label, telefon, cashToCollectUzs = reja; bekor qilingan → deliverable: false; boshqa segment xodimi → 404', async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '100000', stock: '5' });
    const clientId = await customer({ name: 'Yetkazish' });
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '2' }],
      payments: [{ method: 'CASH', amount: '150000' }],
    });
    const actor = actorFor(a.user, 'RETAIL');
    const ctx = await orders.getDeliveryContext(r.body.id, actor);
    expect(ctx).toMatchObject({
      orderId: r.body.id,
      number: r.body.number,
      label: `Z${r.body.number}`,
      segment: 'RETAIL',
      deliverable: true,
      clientId,
      clientName: 'Yetkazish',
      items: [{ name: p.name, qty: '2' }],
      totalUzs: '200000.00',
      cashToCollectUzs: '150000.00',
    });
    expect(ctx.phone).toMatch(/^\+998/);
    await expect(
      orders.getDeliveryContext(r.body.id, actorFor(a.user, 'WHOLESALE')),
    ).rejects.toMatchObject({ code: 'ORDER_NOT_FOUND' });
    await orders.cancel(r.body.id, { reason: 'mijoz rad etdi' }, SYSTEM_ACTOR);
    const after = await orders.getDeliveryContext(r.body.id, SYSTEM_ACTOR);
    expect(after).toMatchObject({ deliverable: false, cashToCollectUzs: '0.00' });
  });
});

describe('getReconciliation va clientBalances.upsertExternal (4.17.6, 4.17.8)', () => {
  it("davr boshigacha qoldiq; davrdagi buyurtma va to'lov qatorlari; bekor qilingani kirmaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const p1 = await product({ retailPrice: '1000000' });
    const p2 = await product({ retailPrice: '500000' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const mk = (productId: string, payments: unknown[] = []) =>
      postOrder(
        a.accessToken,
        { clientId, items: [{ productId, quantity: '1' }], payments },
        { segment: 'WHOLESALE' },
      );
    const o1 = await mk(p1.id, [{ method: 'CASH', amount: '300000' }]);
    const old = new Date('2026-01-10T08:00:00Z');
    await prisma.order.update({ where: { id: o1.body.id }, data: { createdAt: old } });
    await prisma.orderPayment.updateMany({
      where: { orderId: o1.body.id },
      data: { acceptedAt: old, createdAt: old },
    });
    const o2 = await mk(p2.id);
    const pay = await api()
      .post(`/api/v1/orders/${o2.body.id}/payments`)
      .set(bearer(a.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ method: 'CASH', amount: '200000', version: o2.body.version });
    expect(pay.status).toBe(201);
    const o3 = await mk(p2.id);
    await orders.cancel(o3.body.id, { reason: 'x' }, SYSTEM_ACTOR);
    const r = await getReconciliation(
      clientId,
      new Date('2026-06-01T00:00:00Z'),
      new Date(Date.now() + 86_400_000),
    );
    expect(r.openingBalanceUzs).toBe('700000.00');
    expect(r.rows.map((x) => [x.type, x.orderId, x.amountUzs, x.balanceUzs])).toEqual([
      ['ORDER', o2.body.id, '500000.00', '1200000.00'],
      ['PAYMENT', o2.body.id, '200000.00', '1000000.00'],
    ]);
    expect(r.closingBalanceUzs).toBe('1000000.00');
    expect(await getClientBalance(clientId)).toEqual({
      balanceUzs: '1000000.00',
      source: 'ORDERS',
    });
  });

  it('1C snapshot yoziladi va yangilanadi; getClientBalance source: ONE_C', async () => {
    const c1 = await customer({ segment: 'WHOLESALE' });
    const c2 = await customer({ segment: 'WHOLESALE' });
    expect(
      await clientBalances.upsertExternal([
        { clientId: c2, balanceUzs: '10' },
        { clientId: c1, balanceUzs: '1500000', balanceUsd: '120.5' },
      ]),
    ).toEqual({ count: 2 });
    expect(await getClientBalance(c1)).toEqual({
      balanceUzs: '1500000.00',
      balanceUsd: '120.50',
      source: 'ONE_C',
    });
    await clientBalances.upsertExternal([{ clientId: c1, balanceUzs: '900000' }]);
    expect(await getClientBalance(c1)).toEqual({ balanceUzs: '900000.00', source: 'ONE_C' });
    expect(await prisma.clientExternalBalance.count()).toBe(2);
  });
});

describe('fx.getRateAt va kurs hodisasi (4.4, 4.18)', () => {
  it('berilgan paytdagi kurs; yozuvdan oldin — SETTING; exchange_rate.changed bir marta', async () => {
    const got: Array<Record<string, unknown>> = [];
    cleanups.push(
      domainEvents.on('exchange_rate.changed', (p) => void got.push(p as Record<string, unknown>)),
    );
    await rate('12500');
    await rate('12500');
    await rate('13000');
    await waitFor(() => got.length === 2);
    expect(got[0]).toMatchObject({ rate: '12500.0000', source: 'MANUAL' });
    expect(got[1]).toMatchObject({ rate: '13000.0000', source: 'MANUAL' });
    const rows = await prisma.exchangeRate.findMany({ orderBy: { rate: 'asc' } });
    await prisma.exchangeRate.update({
      where: { id: rows[0]!.id },
      data: { effectiveAt: new Date('2026-12-01T00:00:00Z') },
    });
    await prisma.exchangeRate.update({
      where: { id: rows[1]!.id },
      data: { effectiveAt: new Date('2026-12-10T00:00:00Z') },
    });
    const before = await fx.getRateAt(new Date('2026-11-30T00:00:00Z'));
    expect(before).toMatchObject({ source: 'SETTING', effectiveAt: null });
    const mid = await fx.getRateAt(new Date('2026-12-05T00:00:00Z'));
    expect([mid.rate.toString(), mid.source]).toEqual(['12500', 'MANUAL']);
    const late = await fx.getRateAt(new Date('2026-12-10T00:00:00Z'));
    expect(late.rate.toString()).toBe('13000');
  });
});

describe('order.payment_changed hodisasi (4.18)', () => {
  it("nasiyaga to'lov va uni bekor qilish — ikkala hodisa yig'indilar bilan", async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '500000' });
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await postOrder(
      a.accessToken,
      { clientId, items: [{ productId: p.id, quantity: '1' }] },
      { segment: 'WHOLESALE' },
    );
    const got: Array<Record<string, unknown>> = [];
    cleanups.push(
      domainEvents.on('order.payment_changed', (x) => void got.push(x as Record<string, unknown>)),
    );
    const add = await api()
      .post(`/api/v1/orders/${r.body.id}/payments`)
      .set(bearer(a.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ method: 'CASH', amount: '120000', version: r.body.version });
    await api()
      .post(`/api/v1/orders/${r.body.id}/payments/${add.body.payments[0].id}/void`)
      .set(bearer(a.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({});
    await waitFor(() => got.length === 2);
    expect(got).toEqual([
      { orderId: r.body.id, acceptedUzs: '120000.00', paidUzs: '120000.00' },
      { orderId: r.body.id, acceptedUzs: '0.00', paidUzs: '0.00' },
    ]);
  });
});

describe('CONFIRMED buyurtmani berish (4.8.3)', () => {
  it("o'z broni bo'sh qoldiqqa qo'shiladi: qoldiq 3, bron 3 → berildi, qoldiq 0, bron 0", async () => {
    const a = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '100000', stock: '3' });
    const clientId = await customer();
    const r = await postOrder(a.accessToken, {
      clientId,
      items: [{ productId: p.id, quantity: '3' }],
    });
    await confirmExternal(r.body.id, SYSTEM_ACTOR);
    const st = await stockOf(p.id, wh);
    expect([st!.quantity.toString(), st!.reserved.toString()]).toEqual(['3', '3']);
    const d = await deliver(a.accessToken, r.body.id, (await order(r.body.id)).version);
    expect(d.status).toBe(200);
    expect(d.body.status).toBe('DELIVERED');
    const after = await stockOf(p.id, wh);
    expect([after!.quantity.toString(), after!.reserved.toString()]).toEqual(['0', '0']);
    const moves = await prisma.stockMovement.findMany({
      where: { orderId: r.body.id },
      orderBy: { createdAt: 'asc' },
      select: { type: true },
    });
    expect(moves.map((m) => m.type).sort()).toEqual(['RELEASE', 'RESERVE', 'SALE']);
  });
});

describe("Oldindan hisob: to'lov jamidan oshsa (4.8.2)", () => {
  it("EXCEEDS'da paidUzs — kiritilgan to'lovlar yig'indisi (USD kurs bilan)", async () => {
    const op = await createAndLogin('OPERATOR');
    await rate('12500');
    const p = await product({ stock: '5', retailPrice: '100000' });
    const clientId = await customer();
    const res = await api()
      .post('/api/v1/orders/preview')
      .set(bearer(op.accessToken))
      .send({
        clientId,
        items: [{ productId: p.id, quantity: '1' }],
        payments: [
          { method: 'CASH', amount: '150000' },
          { method: 'USD', amount: '10' },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      totalUzs: '100000.00',
      paidUzs: '275000.00',
      discountUzs: '0.00',
      paymentState: 'EXCEEDS',
    });
  });
});

describe('orders.createExternal tekshiruvlari (4.17.6, 4.8.1)', () => {
  const base = (clientId: string, productId: string) => ({
    source: 'ONE_C' as const,
    externalKey: `ext-${Math.random()}`,
    clientId,
    segment: 'RETAIL' as const,
    items: [{ productId, qty: '1', unitPriceUzs: '100000' }],
    isTest: false,
  });

  it("mijoz segmenti mos emas → 409; yashirin → PRODUCT_HIDDEN; o'chirilgan → PRODUCT_NOT_FOUND; manfiy narx → 400", async () => {
    const p = await product();
    const hidden = await product({ isHidden: true });
    const gone = await product();
    await prisma.product.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
    const retail = await customer();
    const ws = await customer({ segment: 'WHOLESALE' });
    await expect(createExternal(base(ws, p.id))).rejects.toMatchObject({
      code: 'ORDER_CLIENT_SEGMENT_MISMATCH',
    });
    await expect(createExternal(base(retail, hidden.id))).rejects.toMatchObject({
      code: 'PRODUCT_HIDDEN',
    });
    await expect(createExternal(base(retail, gone.id))).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
    });
    await expect(
      createExternal({
        ...base(retail, p.id),
        items: [{ productId: p.id, qty: '1', unitPriceUzs: '-1' }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(
      createExternal({
        ...base(retail, p.id),
        items: [{ productId: p.id, qty: '1', unitPriceUzs: '10', unitPriceUsd: '-0.5' }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(await prisma.order.count()).toBe(0);
  });

  it("rateSource RateSource qiymati: 1C kursi → ONE_C, do'kon kursi → MANUAL, kursiz → joriy manba; noto'g'ri kurs → RATE_INVALID", async () => {
    const p = await product();
    const clientId = await customer();
    const one = await createExternal({ ...base(clientId, p.id), rate: '12600' });
    const shop = await createExternal({ ...base(clientId, p.id), source: 'SHOP', rate: '12600' });
    const cur = await createExternal(base(clientId, p.id));
    const src = async (id: string) =>
      (await prisma.order.findUniqueOrThrow({ where: { id } })).rateSource;
    expect(await src(one.orderId)).toBe('ONE_C');
    expect(await src(shop.orderId)).toBe('MANUAL');
    expect(await src(cur.orderId)).toBe('SETTING');
    await rate('12800');
    expect(await src((await createExternal(base(clientId, p.id))).orderId)).toBe('MANUAL');
    await expect(createExternal({ ...base(clientId, p.id), rate: '0' })).rejects.toMatchObject({
      code: 'RATE_INVALID',
    });
  });

  it("bir xil tovar qatorlari bitta qatorga qo'shiladi; narxi farqli bo'lsa → 400", async () => {
    const p = await product();
    const q = await product();
    const clientId = await customer();
    const r = await createExternal({
      ...base(clientId, p.id),
      items: [
        { productId: p.id, qty: '1', unitPriceUzs: '90000' },
        { productId: q.id, qty: '1', unitPriceUzs: '50000' },
        { productId: p.id, qty: '2.5', unitPriceUzs: '90000' },
      ],
    });
    const o = await order(r.orderId);
    expect(
      o.items
        .sort((x, y) => x.position - y.position)
        .map((i) => [i.productId, i.quantity.toString(), i.lineTotalUzs.toString()]),
    ).toEqual([
      [p.id, '3.5', '315000'],
      [q.id, '1', '50000'],
    ]);
    expect([o.totalUzs.toString(), o.itemsQuantity.toString()]).toEqual(['365000', '4.5']);
    await expect(
      createExternal({
        ...base(clientId, p.id),
        items: [
          { productId: p.id, qty: '1', unitPriceUzs: '90000' },
          { productId: p.id, qty: '1', unitPriceUzs: '95000' },
        ],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('1C sinxroni: qulf tartibi va kod bandligi (4.17.6)', () => {
  it("shu kodli MANUAL tovar 1C yozuviga bog'lanadi (ikkinchi nusxa yo'q); keyin externalId bo'yicha topiladi", async () => {
    const manual = await product({ code: 'K-1' });
    const r = await upsertFromExternal([{ externalId: 'x1', code: 'K-1', name: '1C nomi' }]);
    expect(r).toMatchObject({ created: 0, updated: 1, productIds: [manual.id], skipped: [] });
    const row = await prisma.product.findUniqueOrThrow({ where: { id: manual.id } });
    expect(row).toMatchObject({ source: 'ONE_C', externalId: 'x1', name: '1C nomi' });
    const again = await upsertFromExternal([{ externalId: 'x1', code: 'K-1B', name: 'Yangi kod' }]);
    expect(again).toMatchObject({ updated: 1, productIds: [manual.id] });
    expect(await prisma.product.count({ where: { deletedAt: null } })).toBe(1);
  });

  it("o'chirilgan 1C tovarini tiklashda kod band → skipped (500 emas), partiyaning qolgani yoziladi", async () => {
    await upsertFromExternal([{ externalId: 'old', code: 'C-7', name: 'Eski' }]);
    const old = await prisma.product.findFirstOrThrow({ where: { externalId: 'old' } });
    await prisma.product.update({ where: { id: old.id }, data: { deletedAt: new Date() } });
    const taker = await upsertFromExternal([{ externalId: 'new', code: 'C-7', name: 'Yangi' }]);
    expect(taker.created).toBe(1);
    const takerId = taker.productIds[0]!;
    const r = await upsertFromExternal([
      { externalId: 'old', code: 'C-7', name: 'Eski qaytdi' },
      { externalId: 'other', code: 'C-8', name: 'Boshqa' },
    ]);
    expect(r).toMatchObject({
      created: 1,
      updated: 0,
      skipped: [
        { externalId: 'old', code: 'C-7', reason: 'PRODUCT_CODE_TAKEN', productId: takerId },
      ],
    });
    expect(
      (await prisma.product.findUniqueOrThrow({ where: { id: old.id } })).deletedAt,
    ).not.toBeNull();
    expect(await prisma.product.count({ where: { code: 'C-8', deletedAt: null } })).toBe(1);
  });

  it("partiya va «Mijozga berildi» parallel — deadlock yo'q, qoldiq izchil", async () => {
    const a = await createAndLogin('ADMIN');
    const items = [];
    for (let i = 0; i < 6; i++) items.push(await product({ retailPrice: '1000', stock: '50' }));
    // Hamma tovar 1C'ga bog'lanadi (kod bo'yicha).
    await upsertFromExternal(
      items.map((p, i) => ({
        externalId: `d${i}`,
        code: (p as { code: string }).code,
        name: `T${i}`,
        retailPrice: '1000',
      })),
    );
    const clientId = await customer();
    const created = [];
    for (let k = 0; k < 4; k++) {
      created.push(
        (
          await postOrder(a.accessToken, {
            clientId,
            items: items.map((p) => ({ productId: p.id, quantity: '1' })),
          })
        ).body as { id: string; version: number },
      );
    }
    const batch = items
      .map((p, i) => ({
        externalId: `d${i}`,
        code: (p as { code: string }).code,
        name: `T${i}`,
        retailPrice: '1000',
        stocks: [{ warehouseCode: 'MAIN', quantity: '40' }],
      }))
      .reverse();
    const results = await Promise.allSettled([
      ...created.map((o) => deliver(a.accessToken, o.id, o.version)),
      upsertFromExternal(batch),
      upsertFromExternal([...batch].reverse()),
    ]);
    for (const r of results) expect(r.status).toBe('fulfilled');
    const statuses = results
      .slice(0, created.length)
      .map((r) => (r as PromiseFulfilledResult<{ status: number }>).value.status);
    expect(statuses.every((s) => s === 200)).toBe(true);
    for (const p of items) {
      const st = await stockOf(p.id, wh);
      expect(st!.quantity.greaterThanOrEqualTo(0)).toBe(true);
      const row = await prisma.product.findUniqueOrThrow({ where: { id: p.id } });
      expect(row.stockTotal.toString()).toBe(st!.quantity.toString());
    }
  });
});

describe("Tovar kodi bandligi: P2002 indeks bo'yicha (4.5.3)", () => {
  it("band kod → PRODUCT_CODE_TAKEN; parallel yangi brend — kod bandligi deb ko'rinmaydi", async () => {
    const admin = await adminActor();
    await createProduct({ code: 'BUSY', name: 'Bir' }, admin);
    await expect(createProduct({ code: 'BUSY', name: 'Ikki' }, admin)).rejects.toMatchObject({
      code: 'PRODUCT_CODE_TAKEN',
    });
    const other = await createProduct({ code: 'FREE', name: 'Uch' }, admin);
    await expect(
      updateProduct(other.id, { code: 'BUSY', version: other.version }, admin),
    ).rejects.toMatchObject({ code: 'PRODUCT_CODE_TAKEN' });
    const rs = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) =>
        createProduct({ code: `BR${i}`, name: `Brend ${i}`, brandName: 'yangi brend' }, admin),
      ),
    );
    for (const r of rs) expect(r.status).toBe('fulfilled');
    expect(await prisma.brand.count({ where: { name: 'YANGI BREND' } })).toBe(1);
  });
});

describe('Prays ishi idempotent (4.13.3)', () => {
  it("RUNNING'da qolgan ish qayta bajarilsa bitta fayl qoladi; DONE ish qayta bajarilmaydi", async () => {
    const u = await createUser({ role: 'ADMIN' });
    await product({ retailPrice: '1000', stock: '1' });
    const row = await prisma.priceListFile.create({
      data: {
        kind: 'GENERATED',
        format: 'XLSX',
        status: 'RUNNING',
        segment: 'RETAIL',
        createdById: u.id,
        params: {
          format: 'XLSX',
          priceTypeCode: 'RETAIL',
          brandIds: [],
          qualities: [],
          q: '',
          inStockOnly: false,
          showUsd: false,
          showStock: false,
          showFits: true,
        },
      },
    });
    // Oldingi (to'xtab qolgan) urinishning yarim fayli.
    const orphan = await prisma.file.create({
      data: {
        storageKey: `orphan-${row.id}`,
        originalName: 'prays.xlsx',
        mime: 'application/octet-stream',
        sizeBytes: 1,
        sha256: 'x',
        kind: 'FILE',
        status: 'READY',
        purpose: 'PRICE_LIST',
        ownerType: 'PRICE_LIST',
        ownerId: row.id,
      },
    });
    await processPriceListJob(row.id);
    await processPriceListJob(row.id);
    const done = await prisma.priceListFile.findUniqueOrThrow({ where: { id: row.id } });
    expect(done.status).toBe('DONE');
    const live = await prisma.file.findMany({
      where: { ownerType: 'PRICE_LIST', ownerId: row.id, deletedAt: null },
    });
    expect(live.map((f) => f.id)).toEqual([done.fileId]);
    expect(
      (await prisma.file.findUniqueOrThrow({ where: { id: orphan.id } })).deletedAt,
    ).not.toBeNull();
  });
});

describe('Chop etish: registr va escape (7.10.1, S.2.9)', () => {
  it("takroriy type → xato; ro'yxatdan chiqarilgach qayta yozish mumkin", () => {
    const p = {
      type: 'TEST_DOC',
      permission: 'priceLists.create' as const,
      paramsSchema: z.object({}),
      build: async () => ({ html: '<p></p>', filename: 'a.pdf' }),
    };
    const off = registerPrintable(p);
    expect(() => registerPrintable({ ...p })).toThrow(/TEST_DOC/);
    expect(getPrintable('TEST_DOC')).toBe(p);
    off();
    expect(getPrintable('TEST_DOC')).toBeUndefined();
    registerPrintable({ ...p })();
    expect(() => registerPrintable(getPrintable('PRICE_LIST') as never)).toThrow(/PRICE_LIST/);
  });

  it('prays shablonida tovar va mijoz nomi HTML sifatida escape qilinadi', async () => {
    const u = await createUser({ role: 'ADMIN' });
    await product({ name: '<script>alert(1)</script>', stock: '1' });
    await product({ name: '<img src=x onerror=alert(1)>', stock: '1' });
    const clientId = await customer({ name: '<b>Mijoz</b>' });
    const printable = getPrintable('PRICE_LIST')!;
    const { html } = await printable.build(printable.paramsSchema.parse({ clientId }), {
      actor: actorFor(u, 'RETAIL'),
      segment: 'RETAIL',
      locale: 'uz',
    });
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&lt;b&gt;Mijoz&lt;/b&gt;');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<b>Mijoz');
  });
});
