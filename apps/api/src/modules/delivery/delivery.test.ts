import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  courier,
  deliverableOrder,
  fakeExternal,
  fakeStaffPort,
  postDelivery,
  startDeliveryTestWorkers,
  zone,
} from '../../../test/delivery.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import { seedSales, settings } from '../../../test/sales.js';
import { actorFor } from '../../../test/actor.js';
import { botActorFor } from '../../lib/botActor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { cancelOrder } from '../sales/orders.lifecycle.js';
import {
  completeDelivery,
  getCourierCard,
  getMyCash,
  getMyToday,
  getReturnReasons,
  listMyDeliveries,
  prepareClose,
  returnDelivery,
} from './delivery.bot.service.js';

/** 8-modul: yetkazish yozuvi — yaratish, yopish, bekor qilish, tuzatish (8.4, 8.6, 8.17). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startDeliveryTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
const cleanups: Array<() => void> = [];
beforeEach(async () => {
  await seedSales();
});
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

async function setup(o: { cash?: string; price?: string } = {}) {
  const admin = await createAndLogin('ADMIN');
  const c = await courier('Aziz');
  const z = await zone('Chilonzor', o.price ?? '40000');
  const ord = await deliverableOrder(admin.accessToken, { cash: o.cash ?? '0' });
  return { admin, c, z, ...ord, bot: botActorFor(c) };
}

async function created(o: { cash?: string; price?: string } = {}) {
  const s = await setup(o);
  const r = await postDelivery(s.admin.accessToken, {
    orderId: s.orderId,
    courierId: s.c.id,
    zoneId: s.z.id,
  });
  expect(r.status).toBe(201);
  return { ...s, d: r.body as { id: string; code: string; version: number } };
}

describe('Yaratish (8.4.3)', () => {
  it("zona yo'q → 409 DELIVERY_NO_ZONES; kuryer yo'q → 409 DELIVERY_NO_COURIERS; manzilsiz → 400", async () => {
    const admin = await createAndLogin('ADMIN');
    const { orderId } = await deliverableOrder(admin.accessToken);
    const c = await courier();
    const r1 = await postDelivery(admin.accessToken, { orderId, courierId: c.id, zoneId: c.id });
    expect(r1.status).toBe(409);
    expect(r1.body.error.code).toBe('DELIVERY_NO_ZONES');
    const z = await zone();
    await prisma.user.update({ where: { id: c.id }, data: { isActive: false } });
    const r2 = await postDelivery(admin.accessToken, { orderId, courierId: c.id, zoneId: z.id });
    expect(r2.status).toBe(409);
    expect(r2.body.error.code).toBe('DELIVERY_NO_COURIERS');
    await prisma.user.update({ where: { id: c.id }, data: { isActive: true } });
    const r3 = await postDelivery(admin.accessToken, {
      orderId,
      courierId: c.id,
      zoneId: z.id,
      addressText: '',
    });
    expect(r3.status).toBe(400);
    expect(r3.body.error.code).toBe('DELIVERY_ADDRESS_REQUIRED');
    // Koordinata yetarli.
    const r4 = await postDelivery(admin.accessToken, {
      orderId,
      courierId: c.id,
      zoneId: z.id,
      addressText: '',
      lat: 41.3,
      lng: 69.2,
    });
    expect(r4.status).toBe(201);
    expect(r4.body.mapUrl).toContain('41.3');
  });

  it("noto'g'ri kuryer/zona → 400; bekor qilingan buyurtma → 409 DELIVERY_ORDER_NOT_DELIVERABLE", async () => {
    const s = await setup();
    const op = await createUser({ role: 'OPERATOR' });
    const bad1 = await postDelivery(s.admin.accessToken, {
      orderId: s.orderId,
      courierId: op.id,
      zoneId: s.z.id,
    });
    expect(bad1.body.error.code).toBe('DELIVERY_COURIER_INVALID');
    const bad2 = await postDelivery(s.admin.accessToken, {
      orderId: s.orderId,
      courierId: s.c.id,
      zoneId: op.id,
    });
    expect(bad2.body.error.code).toBe('DELIVERY_ZONE_INVALID');
    const bad3 = await postDelivery(s.admin.accessToken, {
      orderId: s.orderId,
      courierId: s.c.id,
      zoneId: s.z.id,
      phone: '12',
    });
    expect(bad3.status).toBe(400);
    expect(bad3.body.error.code).toBe('CLIENT_PHONE_INVALID');
    await cancelOrder(s.orderId, { reason: 'test' }, actorFor(s.admin.user));
    const r = await postDelivery(s.admin.accessToken, {
      orderId: s.orderId,
      courierId: s.c.id,
      zoneId: s.z.id,
    });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('DELIVERY_ORDER_NOT_DELIVERABLE');
  });

  it("kod 5 belgi; zona nomi va narxi nusxa; zona narxi o'zgarsa eski yozuv haqi o'zgarmaydi", async () => {
    const s = await created({ price: '40000' });
    expect(s.d.code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    const row = await prisma.delivery.findUniqueOrThrow({ where: { id: s.d.id } });
    expect(row.zoneName).toBe('Chilonzor');
    expect(row.zonePriceUzs.toString()).toBe('40000');
    const put = await api()
      .put('/api/v1/delivery/zones')
      .set(bearer(s.admin.accessToken))
      .send({ zones: [{ id: s.z.id, name: 'Yunusobod', priceUzs: '55000' }] });
    expect(put.status).toBe(200);
    const r = await completeDelivery(s.bot, s.d.code, {});
    expect(r.delivery.feeUzs).toBe('40000.00');
    expect(r.delivery.zoneName).toBe('Chilonzor');
  });

  it('draft: standartlar, kuryerlar va zonalar; javobda courierBotLinked', async () => {
    const s = await setup({ cash: '150000' });
    const ext = fakeExternal(true);
    cleanups.push(ext.reset);
    const d = await api()
      .get(`/api/v1/deliveries/draft?orderId=${s.orderId}`)
      .set(bearer(s.admin.accessToken));
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({
      cashToCollectUzs: '150000.00',
      notifyClientDefault: true,
      couriers: [{ id: s.c.id, name: 'Aziz', botLinked: true, onRouteCount: 0 }],
      zones: [{ id: s.z.id, name: 'Chilonzor', priceUzs: '40000.00' }],
    });
    expect(d.body.phone).toMatch(/^\+998/);
    const r = await postDelivery(s.admin.accessToken, {
      orderId: s.orderId,
      courierId: s.c.id,
      zoneId: s.z.id,
    });
    expect(r.body.courierBotLinked).toBe(true);
    expect(r.body.cashToCollectUzs).toBe('150000.00');
  });

  it('bir buyurtmaga parallel 5 ta POST → 1 ta 201, qolgani 409; qaytgandan keyin yangisi ochiladi', async () => {
    const s = await setup();
    const rs = await Promise.all(
      Array.from({ length: 5 }, () =>
        postDelivery(s.admin.accessToken, {
          orderId: s.orderId,
          courierId: s.c.id,
          zoneId: s.z.id,
        }),
      ),
    );
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    const bad = rs.filter((r) => r.status === 409);
    expect(bad).toHaveLength(4);
    const ok = rs.find((r) => r.status === 201)!;
    for (const b of bad) {
      expect(b.body.error.code).toBe('DELIVERY_ACTIVE_EXISTS');
      expect(b.body.error.details).toEqual({ deliveryId: ok.body.id, code: ok.body.code });
    }
    await returnDelivery(s.bot, ok.body.code, { reasonCode: 'NO_ANSWER' });
    const again = await postDelivery(s.admin.accessToken, {
      orderId: s.orderId,
      courierId: s.c.id,
      zoneId: s.z.id,
    });
    expect(again.status).toBe(201);
    expect(await prisma.delivery.count({ where: { orderId: s.orderId } })).toBe(2);
  });
});

describe('Yopish (8.4.4)', () => {
  it("kuryer parallel ikki marta «Yetkazildi» → bittasi o'tadi, ikkinchisi DELIVERY_ALREADY_CLOSED; naqd bir marta", async () => {
    const s = await created({ cash: '150000' });
    const rs = await Promise.allSettled([
      completeDelivery(s.bot, s.d.code, { cashCollectedUzs: '150000' }),
      completeDelivery(s.bot, s.d.code, { cashCollectedUzs: '150000' }),
    ]);
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rej = rs.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rej.reason.code).toBe('DELIVERY_ALREADY_CLOSED');
    const cash = await getMyCash(s.bot);
    expect(cash.cashOnHandUzs).toBe('150000.00');
    // Ketma-ket takror ham.
    await expect(
      completeDelivery(s.bot, s.d.code, { cashCollectedUzs: '1' }),
    ).rejects.toMatchObject({
      code: 'DELIVERY_ALREADY_CLOSED',
    });
  });

  it('yetkazildi va qaytdi parallel → faqat bittasi', async () => {
    const s = await created({ cash: '100000' });
    const rs = await Promise.allSettled([
      completeDelivery(s.bot, s.d.code, { cashCollectedUzs: '100000' }),
      returnDelivery(s.bot, s.d.code, { reasonCode: 'NO_ANSWER' }),
    ]);
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const row = await prisma.delivery.findUniqueOrThrow({ where: { id: s.d.id } });
    expect(['DELIVERED', 'RETURNED']).toContain(row.status);
  });

  it('yopish va bekor qilish parallel → faqat bittasi', async () => {
    const s = await created();
    const rs = await Promise.all([
      completeDelivery(s.bot, s.d.code).then(
        () => 'ok',
        (e: { code: string }) => e.code,
      ),
      api()
        .post(`/api/v1/deliveries/${s.d.id}/cancel`)
        .set(bearer(s.admin.accessToken))
        .send({ version: s.d.version })
        .then((r) => (r.status === 200 ? 'ok' : (r.body.error.code as string))),
    ]);
    expect(rs.filter((x) => x === 'ok')).toHaveLength(1);
  });

  it('olinadigan pul 0 → summasiz yopiladi; > 0 → summasiz 400 DELIVERY_CASH_REQUIRED', async () => {
    const s0 = await created({ cash: '0' });
    expect(await prepareClose(s0.bot, s0.d.code)).toEqual({
      code: s0.d.code,
      cashToCollectUzs: '0.00',
      needsCash: false,
    });
    const r0 = await completeDelivery(s0.bot, s0.d.code);
    expect(r0.delivery.cashCollectedUzs).toBe('0.00');
    expect(r0.delivery.closedVia).toBe('BOT');

    const admin = s0.admin;
    const ord = await deliverableOrder(admin.accessToken, { cash: '150000' });
    const r = await postDelivery(admin.accessToken, {
      orderId: ord.orderId,
      courierId: s0.c.id,
      zoneId: s0.z.id,
    });
    expect((await prepareClose(s0.bot, r.body.code)).needsCash).toBe(true);
    await expect(completeDelivery(s0.bot, r.body.code)).rejects.toMatchObject({
      code: 'DELIVERY_CASH_REQUIRED',
    });
  });

  it("kam naqd 150 000 o'rniga 100 000 → shortfall 50 000, adminlarga DELIVERED_SHORT; yopish hisoboti", async () => {
    const s = await created({ cash: '150000', price: '30000' });
    const admin2 = await createUser({ role: 'ADMIN' });
    const events: Array<Record<string, unknown>> = [];
    cleanups.push(domainEvents.on('delivery.delivered', (p) => void events.push({ ...p })));
    const r = await completeDelivery(s.bot, s.d.code, { cashCollectedUzs: '100000' });
    expect(r.delivery.shortfallUzs).toBe('50000.00');
    expect(r.report).toEqual({
      todayDeliveredCount: 1,
      todayReturnedCount: 0,
      todayFeeUzs: '30000.00',
      cashOnHandUzs: '100000.00',
    });
    await waitFor(() => events.length === 1);
    expect(events[0]).toMatchObject({
      cashToCollectUzs: '150000.00',
      cashCollectedUzs: '100000.00',
      shortfallUzs: '50000.00',
      feeUzs: '30000.00',
    });
    const who = async () =>
      (await prisma.notification.findMany({ where: { type: 'DELIVERY_DELIVERED_SHORT' } })).map(
        (x) => x.userId,
      );
    await waitFor(async () => (await who()).includes(admin2.id));
    expect(await who()).toEqual(expect.arrayContaining([s.admin.user.id, admin2.id]));
    expect(await prisma.notification.count({ where: { type: 'DELIVERY_DELIVERED' } })).toBe(0);
  });

  it("yaratgan xodim admin va naqd to'liq → xabar yo'q; operator yaratsa unga DELIVERY_DELIVERED", async () => {
    const s = await created({ cash: '50000' });
    await completeDelivery(s.bot, s.d.code, { cashCollectedUzs: '50000' });
    await new Promise((r) => setTimeout(r, 300));
    expect(await prisma.notification.count({ where: { type: { startsWith: 'DELIVERY_' } } })).toBe(
      0,
    );
    const op = await createAndLogin('OPERATOR');
    const ord = await deliverableOrder(op.accessToken);
    const r = await postDelivery(op.accessToken, {
      orderId: ord.orderId,
      courierId: s.c.id,
      zoneId: s.z.id,
    });
    expect(r.status).toBe(201);
    await completeDelivery(s.bot, r.body.code);
    await waitFor(async () =>
      (await prisma.notification.findMany({ where: { type: 'DELIVERY_DELIVERED' } })).some(
        (n) => n.userId === op.user.id,
      ),
    );
  });

  it('qaytdi: sababsiz 400; zona 40 000, foiz 50 → haq 20 000, naqd 0; adminlarga DELIVERY_RETURNED', async () => {
    const s = await created({ cash: '150000', price: '40000' });
    await expect(returnDelivery(s.bot, s.d.code, {})).rejects.toMatchObject({
      code: 'DELIVERY_REASON_REQUIRED',
    });
    await expect(returnDelivery(s.bot, s.d.code, { reasonCode: 'OTHER' })).rejects.toMatchObject({
      code: 'DELIVERY_REASON_REQUIRED',
    });
    await expect(returnDelivery(s.bot, s.d.code, { reasonCode: 'NOPE' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect((await getReturnReasons()).map((r) => r.code)).toContain('NO_ANSWER');
    const r = await returnDelivery(s.bot, s.d.code, { reasonText: 'Darvoza yopiq' });
    expect(r.delivery).toMatchObject({
      status: 'RETURNED',
      feeUzs: '20000.00',
      cashCollectedUzs: '0.00',
      returnReasonCode: 'OTHER',
      returnReasonText: 'Darvoza yopiq',
      returnPercentUsed: 50,
    });
    await waitFor(async () =>
      (await prisma.notification.findMany({ where: { type: 'DELIVERY_RETURNED' } })).some(
        (n) => n.userId === s.admin.user.id,
      ),
    );
  });

  it('foiz sozlamasi yopilgan paytdagisi: 40 000 × 30% = 12 000', async () => {
    await settings({ 'delivery.returnPercent': 30 });
    const s = await created({ price: '40000' });
    const r = await returnDelivery(s.bot, s.d.code, { reasonCode: 'REFUSED' });
    expect(r.delivery.feeUzs).toBe('12000.00');
  });

  it('bekor qilingan yozuvni kuryer yopsa 409 DELIVERY_CANCELLED; boshqa kuryer kodi → 404', async () => {
    const s = await created();
    const other = botActorFor(await courier());
    await expect(completeDelivery(other, s.d.code)).rejects.toMatchObject({
      code: 'DELIVERY_NOT_FOUND',
      status: 404,
    });
    await expect(getCourierCard(other, s.d.code)).rejects.toMatchObject({
      code: 'DELIVERY_NOT_FOUND',
    });
    const c = await api()
      .post(`/api/v1/deliveries/${s.d.id}/cancel`)
      .set(bearer(s.admin.accessToken))
      .send({ version: s.d.version, reason: "mijoz o'zi oldi" });
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ status: 'CANCELLED', feeUzs: null });
    await expect(completeDelivery(s.bot, s.d.code)).rejects.toMatchObject({
      code: 'DELIVERY_CANCELLED',
    });
    await expect(prepareClose(s.bot, s.d.code)).rejects.toMatchObject({
      code: 'DELIVERY_CANCELLED',
    });
    const again = await api()
      .post(`/api/v1/deliveries/${s.d.id}/cancel`)
      .set(bearer(s.admin.accessToken))
      .send({ version: c.body.version });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('DELIVERY_INVALID_STATE');
  });

  it('yaratmagan operator bekor qilsa 403; yaratgan operator qila oladi', async () => {
    const s = await setup();
    const op1 = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const r = await postDelivery(op1.accessToken, {
      orderId: s.orderId,
      courierId: s.c.id,
      zoneId: s.z.id,
    });
    const bad = await api()
      .post(`/api/v1/deliveries/${r.body.id}/cancel`)
      .set(bearer(op2.accessToken))
      .send({ version: 0 });
    expect(bad.status).toBe(403);
    const stale = await api()
      .post(`/api/v1/deliveries/${r.body.id}/cancel`)
      .set(bearer(op1.accessToken))
      .send({ version: 7 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    const ok = await api()
      .post(`/api/v1/deliveries/${r.body.id}/cancel`)
      .set(bearer(op1.accessToken))
      .send({ version: 0 });
    expect(ok.status).toBe(200);
  });

  it('yopilganda recordActivity va payroll.work_changed; CRM orqali yopish closedVia = CRM', async () => {
    const port = fakeStaffPort();
    cleanups.push(port.reset);
    const s = await created();
    const changed: Array<{ userId: string; month: string }> = [];
    cleanups.push(domainEvents.on('payroll.work_changed', (p) => void changed.push(p)));
    const r = await api()
      .post(`/api/v1/deliveries/${s.d.id}/close`)
      .set(bearer(s.admin.accessToken))
      .send({ result: 'DELIVERED', version: s.d.version });
    expect(r.status).toBe(200);
    expect(r.body.delivery.closedVia).toBe('CRM');
    expect(r.body.report.todayFeeUzs).toBeUndefined();
    await waitFor(() => changed.length === 1);
    expect(changed[0]).toEqual({ userId: s.c.id, month: new Date().toISOString().slice(0, 7) });
    expect(port.activity).toEqual([
      expect.objectContaining({
        userId: s.c.id,
        kind: 'EXTERNAL',
        source: 'courier',
        inZone: true,
      }),
    ]);
  });

  it('CRM yopishda eski version → 409 CONFLICT', async () => {
    const s = await created();
    const r = await api()
      .post(`/api/v1/deliveries/${s.d.id}/close`)
      .set(bearer(s.admin.accessToken))
      .send({ result: 'DELIVERED', version: s.d.version + 3 });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('CONFLICT');
  });
});

describe("Ko'rinish va tuzatish (8.4.6, 8.4.9, 8.2.5)", () => {
  it("deliveries.seeFee'siz xodim ro'yxat, yozuv va zonalarda narx/haqni ko'rmaydi", async () => {
    const s = await created();
    await completeDelivery(s.bot, s.d.code);
    const op = await createAndLogin('OPERATOR');
    const list = await api().get('/api/v1/deliveries').set(bearer(op.accessToken));
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).not.toHaveProperty('feeUzs');
    expect(list.body.items[0]).not.toHaveProperty('zonePriceUzs');
    const one = await api().get(`/api/v1/deliveries/${s.d.id}`).set(bearer(op.accessToken));
    expect(one.body).not.toHaveProperty('feeUzs');
    expect(one.body.itemsSnapshot).toEqual([{ name: expect.any(String), qty: '1' }]);
    const zones = await api().get('/api/v1/delivery/zones').set(bearer(op.accessToken));
    expect(zones.body.items[0]).not.toHaveProperty('priceUzs');
    const adm = await api().get('/api/v1/deliveries').set(bearer(s.admin.accessToken));
    expect(adm.body.items[0]).toMatchObject({ feeUzs: '40000.00', zonePriceUzs: '40000.00' });
    // Kuryerning o'ziga o'z narxi ko'rinadi (bot kartochkasi).
    const s2 = await deliverableOrder(s.admin.accessToken);
    const r2 = await postDelivery(s.admin.accessToken, {
      orderId: s2.orderId,
      courierId: s.c.id,
      zoneId: s.z.id,
    });
    expect((await getCourierCard(s.bot, r2.body.code.toLowerCase())).zonePriceUzs).toBe('40000.00');
  });

  it("PATCH DELIVERED → RETURNED: haq qayta hisoblanadi, audit; faqat naqd o'zgarsa haq o'zgarmaydi", async () => {
    const s = await created({ cash: '100000', price: '40000' });
    const c = await completeDelivery(s.bot, s.d.code, { cashCollectedUzs: '100000' });
    const p1 = await api()
      .patch(`/api/v1/deliveries/${s.d.id}`)
      .set(bearer(s.admin.accessToken))
      .send({ cashCollectedUzs: '90000', version: c.delivery.version });
    expect(p1.status).toBe(200);
    expect(p1.body).toMatchObject({
      feeUzs: '40000.00',
      cashCollectedUzs: '90000.00',
      shortfallUzs: '10000.00',
    });
    const p2 = await api()
      .patch(`/api/v1/deliveries/${s.d.id}`)
      .set(bearer(s.admin.accessToken))
      .send({ result: 'RETURNED', reasonCode: 'REFUSED', version: p1.body.version });
    expect(p2.status).toBe(200);
    expect(p2.body).toMatchObject({
      status: 'RETURNED',
      feeUzs: '20000.00',
      cashCollectedUzs: '0.00',
    });
    const audit = await prisma.auditLog.findMany({
      where: { action: 'delivery.update', entityId: s.d.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(audit).toHaveLength(2);
    expect(audit[1]!.before).toMatchObject({ status: 'DELIVERED', feeUzs: '40000.00' });
    expect(audit[1]!.after).toMatchObject({ status: 'RETURNED', feeUzs: '20000.00' });
    // Qaytadan DELIVERED: naqd majburiy.
    const p3 = await api()
      .patch(`/api/v1/deliveries/${s.d.id}`)
      .set(bearer(s.admin.accessToken))
      .send({ result: 'DELIVERED', version: p2.body.version });
    expect(p3.body.error.code).toBe('DELIVERY_CASH_REQUIRED');
    // ON_ROUTE yozuvni PATCH qilib bo'lmaydi.
    const ord = await deliverableOrder(s.admin.accessToken);
    const d2 = await postDelivery(s.admin.accessToken, {
      orderId: ord.orderId,
      courierId: s.c.id,
      zoneId: s.z.id,
    });
    const p4 = await api()
      .patch(`/api/v1/deliveries/${d2.body.id}`)
      .set(bearer(s.admin.accessToken))
      .send({ result: 'RETURNED', reasonCode: 'REFUSED', version: 0 });
    expect(p4.body.error.code).toBe('DELIVERY_INVALID_STATE');
  });

  it("ro'yxat: status, CLOSED, orderId, q va kursor", async () => {
    const s = await created();
    const ids = [s.d.id];
    for (let i = 0; i < 3; i++) {
      const o = await deliverableOrder(s.admin.accessToken);
      const r = await postDelivery(s.admin.accessToken, {
        orderId: o.orderId,
        courierId: s.c.id,
        zoneId: s.z.id,
      });
      ids.push(r.body.id);
      if (i === 0) await completeDelivery(s.bot, r.body.code);
    }
    const t = bearer(s.admin.accessToken);
    const onRoute = await api().get('/api/v1/deliveries?status=ON_ROUTE').set(t);
    expect(onRoute.body.items).toHaveLength(3);
    const closed = await api().get('/api/v1/deliveries?status=CLOSED&period=TODAY').set(t);
    expect(closed.body.items).toHaveLength(1);
    const byOrder = await api().get(`/api/v1/deliveries?orderId=${s.orderId}`).set(t);
    expect(byOrder.body.items.map((x: { id: string }) => x.id)).toEqual([s.d.id]);
    const byCode = await api().get(`/api/v1/deliveries?q=${s.d.code.toLowerCase()}`).set(t);
    expect(byCode.body.items[0].id).toBe(s.d.id);
    const p1 = await api().get('/api/v1/deliveries?limit=2').set(t);
    expect(p1.body.items).toHaveLength(2);
    const p2 = await api().get(`/api/v1/deliveries?limit=2&cursor=${p1.body.nextCursor}`).set(t);
    expect(p2.body.items).toHaveLength(2);
    expect(p2.body.nextCursor).toBeNull();
    const all = [...p1.body.items, ...p2.body.items].map((x: { id: string }) => x.id);
    expect(new Set(all)).toEqual(new Set(ids));
    // Boshqa segment ko'rmaydi.
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const w = await api().get('/api/v1/deliveries').set(bearer(wm.accessToken));
    expect(w.body.items).toHaveLength(0);
    const one = await api().get(`/api/v1/deliveries/${s.d.id}`).set(bearer(wm.accessToken));
    expect(one.status).toBe(404);
  });
});

describe('Kuryer boti (8.6)', () => {
  it("listMyDeliveries: faqat o'zining ON_ROUTE, eskisi birinchi; getMyToday va getMyCash", async () => {
    const s = await created({ cash: '70000' });
    const o2 = await deliverableOrder(s.admin.accessToken);
    await postDelivery(s.admin.accessToken, {
      orderId: o2.orderId,
      courierId: s.c.id,
      zoneId: s.z.id,
    });
    const other = await courier();
    const o3 = await deliverableOrder(s.admin.accessToken);
    await postDelivery(s.admin.accessToken, {
      orderId: o3.orderId,
      courierId: other.id,
      zoneId: s.z.id,
    });
    const l = await listMyDeliveries(s.bot, { limit: 50 });
    expect(l.totalOnRoute).toBe(2);
    expect(l.items[0]!.code).toBe(s.d.code);
    expect(l.items[0]).toMatchObject({
      cashToCollectUzs: '70000.00',
      zoneName: 'Chilonzor',
      addressText: 'Chilonzor 9',
    });
    await completeDelivery(s.bot, s.d.code, { cashCollectedUzs: '70000' });
    expect(await getMyToday(s.bot)).toEqual({
      deliveredCount: 1,
      returnedCount: 0,
      feeUzs: '40000.00',
      onRouteCount: 1,
      cashOnHandUzs: '70000.00',
    });
    expect((await getMyCash(s.bot)).lastHandovers).toEqual([]);
  });

  it("courier.self'siz bot actor → 403; operator actor kuryer funksiyasini chaqira olmaydi", async () => {
    const s = await created();
    const master = botActorFor(await createUser({ role: 'MASTER' }));
    await expect(listMyDeliveries(master)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    });
    await expect(completeDelivery(master, s.d.code)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const op = actorFor(await createUser({ role: 'OPERATOR' }));
    await expect(completeDelivery(op, s.d.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('yaratilganda kuryerga kartochka (dedupeKey), bekor qilinganda xabar', async () => {
    const ext = fakeExternal();
    cleanups.push(ext.reset);
    const s = await created({ cash: '10000' });
    await waitFor(() => ext.sent.some((m) => m.msg.code === 'delivery.card'));
    const card = ext.sent.find((m) => m.msg.code === 'delivery.card')!;
    expect(card.userId).toBe(s.c.id);
    expect(card.dedupeKey).toBe(`delivery:${s.d.id}:card`);
    expect(card.msg.params).toMatchObject({ code: s.d.code, cashToCollectUzs: '10000.00' });
    expect(card.msg.buttons![0]!.map((b) => b.payload)).toEqual([
      { code: s.d.code },
      { code: s.d.code },
    ]);
    await api()
      .post(`/api/v1/deliveries/${s.d.id}/cancel`)
      .set(bearer(s.admin.accessToken))
      .send({ version: 0 });
    await waitFor(() => ext.sent.some((m) => m.msg.code === 'delivery.cancelled'));
  });

  it("4-modul buyurtmasi bekor qilinsa yo'ldagi yetkazish ham bekor bo'ladi", async () => {
    const s = await created();
    await cancelOrder(s.orderId, { reason: 'mijoz rad etdi' }, actorFor(s.admin.user));
    await waitFor(
      async () =>
        (await prisma.delivery.findUniqueOrThrow({ where: { id: s.d.id } })).status === 'CANCELLED',
    );
  });

  it('faolsizlantirilgan kuryerda ON_ROUTE qolsa adminlarga COURIER_INACTIVE', async () => {
    const s = await created();
    const r = await api()
      .patch(`/api/v1/users/${s.c.id}`)
      .set(bearer(s.admin.accessToken))
      .send({ isActive: false, version: s.c.version });
    expect(r.status).toBe(200);
    await waitFor(
      async () =>
        (await prisma.notification.count({
          where: { type: 'COURIER_INACTIVE', userId: s.admin.user.id },
        })) === 1,
    );
  });
});
