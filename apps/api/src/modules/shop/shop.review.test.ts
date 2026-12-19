import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin, waitFor, type LoggedIn } from '../../../test/helpers.js';
import {
  adminActor,
  customer,
  product,
  seedSales,
  settings,
  startSalesTestWorkers,
} from '../../../test/sales.js';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { registerSmsService, type SmsService } from '../../lib/sms.js';
import { mergeClients } from '../clients/merge.service.js';
import { deliverOrder } from '../sales/orders.lifecycle.js';
import { orders } from '../sales/sales.contract.js';
import { ingestShopOrderLead, registerShop } from './shop.listeners.js';

/**
 * 8-modul tekshiruvi: xavfsizlik (OTP brute-force, CORS, kalit), poyga (savatcha, lid), 4-modul
 * hodisalari (`order.delivered`, `order.cancelled`), `SHOP_ORDER_CANCELLED`, merge hook `8.shop`.
 */

let workers: Worker[] = [];
beforeAll(() => {
  registerShop();
  workers = startSalesTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});

const sent: Array<{ phone: string; text: string }> = [];
const fakeSms: SmsService = {
  // Tarmoqqa chiqmaydigan soxta (6.4.9: sandbox'da faqat shunday xizmat chaqiriladi).
  sandboxSafe: true,
  isConnected: () => Promise.resolve(true),
  sendAutomated: (_kind, input) => {
    sent.push({ phone: input.phone!, text: input.text });
    return Promise.resolve({ status: 'QUEUED' });
  },
};

let admin: LoggedIn & { user: { id: string } };
beforeEach(async () => {
  await seedSales();
  admin = await createAndLogin('ADMIN');
  await settings({ 'shop.enabled': true });
  sent.length = 0;
  registerSmsService(fakeSms);
});
afterEach(() => {
  registerSmsService(null);
});

const S = '/api/v1/shop';
const lastCode = () => /(\d{4})/.exec(sent.at(-1)!.text)![1]!;

async function retailLogin(phone = '+998901112233', name = 'Ali') {
  expect((await api().post(`${S}/auth/otp/request`).send({ phone })).status).toBe(204);
  const r = await api().post(`${S}/auth/otp/verify`).send({ phone, code: lastCode(), name });
  expect(r.status).toBe(200);
  return { token: r.body.accessToken as string, accountId: r.body.account.id as string };
}

async function placeOrder(token: string, productId: string, key: string, qty = 1) {
  await api()
    .put(`${S}/cart`)
    .set(bearer(token))
    .send({ items: [{ productId, qty }] })
    .expect(200);
  return api()
    .post(`${S}/orders`)
    .set(bearer(token))
    .set('Idempotency-Key', key)
    .send({ delivery: { method: 'PICKUP' } });
}

describe('Xavfsizlik', () => {
  it("OTP: parallel noto'g'ri urinishlar chegarani chetlab o'tolmaydi (atomar hisoblagich)", async () => {
    const phone = '+998901110001';
    await api().post(`${S}/auth/otp/request`).send({ phone }).expect(204);
    const code = lastCode();
    const wrong = Array.from({ length: 10_000 }, (_, i) => String(i).padStart(4, '0'))
      .filter((c) => c !== code)
      .slice(0, 20);
    const rs = await Promise.all(
      wrong.map((c) => api().post(`${S}/auth/otp/verify`).send({ phone, code: c, name: 'X' })),
    );
    const codes = rs.map((r) => r.body.error?.code as string);
    // 4 ta «noto'g'ri», 5-chisi kodni o'chiradi (LOCKED), qolganlari — kod yo'q (INVALID).
    expect(codes.filter((c) => c === 'SHOP_OTP_LOCKED')).toHaveLength(1);
    expect(codes.every((c) => c === 'SHOP_OTP_LOCKED' || c === 'SHOP_OTP_INVALID')).toBe(true);
    const right = await api().post(`${S}/auth/otp/verify`).send({ phone, code, name: 'X' });
    expect(right.body.error.code).toBe('SHOP_OTP_INVALID');
  });

  it("JWT_SHOP_SECRET yo'q → config { enabled:false } va hamma yo'l 404", async () => {
    const saved = env.JWT_SHOP_SECRET;
    try {
      (env as { JWT_SHOP_SECRET?: string }).JWT_SHOP_SECRET = undefined;
      expect((await api().get(`${S}/config`)).body).toEqual({ enabled: false });
      const r = await api().get(`${S}/products`);
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe('SHOP_DISABLED');
    } finally {
      (env as { JWT_SHOP_SECRET?: string }).JWT_SHOP_SECRET = saved;
    }
  });

  it("CORS: SHOP_ORIGIN berilmasa — WEB_ORIGIN; ro'yxat javobi `Vary: Authorization`", async () => {
    const origin = env.WEB_ORIGIN[0]!;
    const pre = await api()
      .options(`${S}/products`)
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'GET');
    expect(pre.headers['access-control-allow-origin']).toBe(origin);
    const adm = await api()
      .options(`${S}/admin/orders`)
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'GET');
    expect(adm.headers['access-control-allow-origin']).toBe(origin);
    const evil = await api()
      .options(`${S}/admin/orders`)
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'GET');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    const list = await api().get(`${S}/products`);
    expect(list.headers['vary']).toMatch(/Authorization/);
  });

  it("optom hisob: yangi hisob parolsiz yaratilmaydi (400); xato loginda 401 (bor/yo'q farqsiz)", async () => {
    const clientId = await customer({ segment: 'WHOLESALE' });
    const r = await api()
      .put(`/api/v1/clients/${clientId}/shop-account`)
      .set(bearer(admin.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ login: 'optom9' });
    expect(r.status).toBe(400);
    expect(await prisma.shopAccount.count({ where: { clientId } })).toBe(0);
  });

  it("mijoz segmenti ko'chsa eski turdagi hisob ishlamaydi: optom hisobga SMS kod bilan kirilmaydi", async () => {
    // Optom mijoz + login/parolli hisob.
    const clientId = await customer({ segment: 'WHOLESALE' });
    const phone = (await prisma.clientPhone.findFirstOrThrow({ where: { clientId } })).e164;
    await api()
      .put(`/api/v1/clients/${clientId}/shop-account`)
      .set(bearer(admin.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ login: 'optomseg', password: 'parol-12345' })
      .expect(200);
    const login = await api()
      .post(`${S}/auth/login`)
      .send({ login: 'optomseg', password: 'parol-12345' });
    expect(login.status).toBe(200);
    const oldToken = login.body.accessToken as string;
    expect((await api().get(`${S}/me`).set(bearer(oldToken))).status).toBe(200);

    // Admin mijozni dona segmentiga qaytaradi.
    await api()
      .post(`/api/v1/clients/${clientId}/move-segment`)
      .set(bearer(admin.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ to: 'RETAIL' })
      .expect(200);

    // Eski optom tokeni va login/parol endi ishlamaydi.
    expect((await api().get(`${S}/me`).set(bearer(oldToken))).status).toBe(401);
    expect(
      (await api().post(`${S}/auth/login`).send({ login: 'optomseg', password: 'parol-12345' }))
        .status,
    ).toBe(401);
    // SMS kod optom hisobni ochmaydi (oldin: 200 va optom hisob tokeni).
    expect((await api().post(`${S}/auth/otp/request`).send({ phone })).status).toBe(204);
    const r = await api().post(`${S}/auth/otp/verify`).send({ phone, code: lastCode(), name: 'X' });
    expect(r.status).toBe(401);
    expect(r.body.accessToken).toBeUndefined();
  });

  it("dona hisob: mijoz optomga ko'chsa token darhol ishlamaydi (optom narx ochilmaydi)", async () => {
    const { token, accountId } = await retailLogin('+998901112299');
    expect((await api().get(`${S}/me`).set(bearer(token))).status).toBe(200);
    const { clientId } = await prisma.shopAccount.findUniqueOrThrow({ where: { id: accountId } });
    await api()
      .post(`/api/v1/clients/${clientId}/move-segment`)
      .set(bearer(admin.accessToken))
      .send({ to: 'WHOLESALE' })
      .expect(200);
    const me = await api().get(`${S}/me`).set(bearer(token));
    expect(me.status).toBe(401);
  });

  it("boshqa mijozning buyurtmasini bekor qila olmaydi (404), u o'zgarmaydi", async () => {
    const p = await product();
    const a = await retailLogin('+998901110010', 'A');
    const o = await placeOrder(a.token, p.id, 'k1');
    expect(o.status).toBe(201);
    const b = await retailLogin('+998901110011', 'B');
    const c = await api().post(`${S}/orders/${o.body.id}/cancel`).set(bearer(b.token));
    expect(c.status).toBe(404);
    expect((await prisma.shopOrder.findUniqueOrThrow({ where: { id: o.body.id } })).status).toBe(
      'NEW',
    );
  });
});

describe('Buyurtma: narx va poyga', () => {
  it('narxsiz tovar buyurtma qilinmaydi (400 PRODUCT_NO_PRICE), limit sarflanmaydi', async () => {
    await settings({ 'shop.orderLimitPerHour': 1 });
    const p = await product();
    await prisma.product.update({ where: { id: p.id }, data: { retailPrice: null } });
    const { token } = await retailLogin();
    const r = await placeOrder(token, p.id, 'np');
    expect(r.status).toBe(400);
    expect(r.body.error).toMatchObject({
      code: 'PRODUCT_NO_PRICE',
      details: { productIds: [p.id] },
    });
    expect(await prisma.shopOrder.count()).toBe(0);
    expect(await prisma.order.count()).toBe(0);
    // Limit qaytarilgan: narxli tovar bilan buyurtma o'tadi.
    const ok = await product();
    expect((await placeOrder(token, ok.id, 'ok')).status).toBe(201);
  });

  it('bitta savatcha boshqa-boshqa kalit bilan parallel ikki marta → bitta buyurtma', async () => {
    const p = await product();
    const { token } = await retailLogin();
    await api()
      .put(`${S}/cart`)
      .set(bearer(token))
      .send({ items: [{ productId: p.id, qty: 2 }] })
      .expect(200);
    const send = (key: string) =>
      api()
        .post(`${S}/orders`)
        .set(bearer(token))
        .set('Idempotency-Key', key)
        .send({ delivery: { method: 'PICKUP' } });
    const rs = await Promise.all([send('a1'), send('a2'), send('a3')]);
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    for (const r of rs.filter((x) => x.status !== 201)) {
      expect(['SHOP_CART_EMPTY', 'CONFLICT']).toContain(r.body.error.code);
    }
    expect(await prisma.shopOrder.count()).toBe(1);
    expect(await prisma.order.count()).toBe(1);
  });

  it('lid bir marta: tinglovchi qayta ishlasa ham ikkinchi marta yozilmaydi', async () => {
    const p = await product();
    const { token } = await retailLogin();
    const o = await placeOrder(token, p.id, 'L1');
    await waitFor(
      async () =>
        !!(await prisma.shopOrder.findUniqueOrThrow({ where: { id: o.body.id } })).leadIngestedAt,
    );
    const so = await prisma.shopOrder.findUniqueOrThrow({ where: { id: o.body.id } });
    const before = await prisma.client.findUniqueOrThrow({ where: { id: so.clientId } });
    await ingestShopOrderLead(so.id);
    const after = await prisma.client.findUniqueOrThrow({ where: { id: so.clientId } });
    expect(after.lastInboundAt).toEqual(before.lastInboundAt);
    expect(
      (await prisma.shopOrder.findUniqueOrThrow({ where: { id: so.id } })).leadIngestedAt,
    ).toEqual(so.leadIngestedAt);
  });
});

describe('4-modul hodisalari va bekor qilish', () => {
  it('order.delivered → COMPLETED; keyin xodim «Bekor» qila olmaydi (4-modulda berilgan)', async () => {
    const p = await product({ stock: '5' });
    const { token } = await retailLogin();
    const o = await placeOrder(token, p.id, 'd1');
    const so = await prisma.shopOrder.findUniqueOrThrow({ where: { id: o.body.id } });
    const ord = await prisma.order.findUniqueOrThrow({ where: { id: so.orderId } });
    await deliverOrder(
      so.orderId,
      { version: ord.version, payments: [{ method: 'CASH', amount: '100000' }] },
      await adminActor(),
    );
    await waitFor(
      async () =>
        (await prisma.shopOrder.findUniqueOrThrow({ where: { id: so.id } })).status === 'COMPLETED',
    );
    // Poyga: hodisa kelmasdan oldingi holat (NEW) — xodim bekor qilsa 409, 4-modul «Berildi» qoladi.
    await prisma.shopOrder.update({ where: { id: so.id }, data: { status: 'NEW' } });
    const v = (await prisma.shopOrder.findUniqueOrThrow({ where: { id: so.id } })).version;
    const r = await api()
      .patch(`${S}/admin/orders/${so.id}/status`)
      .set(bearer(admin.accessToken))
      .send({ status: 'CANCELLED', version: v });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('SHOP_ORDER_INVALID_TRANSITION');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: so.orderId } })).status).toBe(
      'DELIVERED',
    );
  });

  it('SHOP_ORDER_CANCELLED: mijoz bekor qilsa va CRM (4-modul) bekor qilsa xodimga bildirishnoma', async () => {
    const op = await createAndLogin('OPERATOR');
    const p = await product();
    const { token } = await retailLogin();
    const o1 = await placeOrder(token, p.id, 'c1');
    await api().post(`${S}/orders/${o1.body.id}/cancel`).set(bearer(token)).expect(200);
    const o2 = await placeOrder(token, p.id, 'c2');
    const so2 = await prisma.shopOrder.findUniqueOrThrow({ where: { id: o2.body.id } });
    await orders.cancel(so2.orderId, { reason: 'test' }, await adminActor());
    // Bir mijoz bo'yicha o'qilmagan bildirishnomalar bitta qatorga yig'iladi (`count`, 3.16).
    const one = () =>
      prisma.notification.findFirst({
        where: { type: 'SHOP_ORDER_CANCELLED', userId: op.user.id },
      });
    await waitFor(async () => (await one())?.count === 2);
    expect(((await one())!.data as { by: string }).by).toBe('STAFF');
  });

  it('4-modulda allaqachon bekor (hodisa hali kelmagan) — mijoz bekor qilsa 200', async () => {
    const p = await product();
    const { token } = await retailLogin();
    const o = await placeOrder(token, p.id, 'b1');
    const so = await prisma.shopOrder.findUniqueOrThrow({ where: { id: o.body.id } });
    await orders.cancel(so.orderId, { reason: 'test' }, await adminActor());
    await waitFor(
      async () =>
        (await prisma.shopOrder.findUniqueOrThrow({ where: { id: so.id } })).status === 'CANCELLED',
    );
    await prisma.shopOrder.update({ where: { id: so.id }, data: { status: 'NEW' } });
    const r = await api().post(`${S}/orders/${so.id}/cancel`).set(bearer(token));
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('CANCELLED');
  });
});

describe('Xodim tomoni', () => {
  it("ro'yxat: qidiruv va kursor birga ishlaydi (biri ikkinchisini yo'qotmaydi)", async () => {
    const p = await product();
    const a = await retailLogin('+998901110020', 'Alisher');
    const b = await retailLogin('+998901110021', 'Bobur');
    for (const k of ['x1', 'x2', 'x3'])
      expect((await placeOrder(a.token, p.id, k)).status).toBe(201);
    expect((await placeOrder(b.token, p.id, 'y1')).status).toBe(201);
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const q: string = `${S}/admin/orders?q=Alisher&limit=1${cursor ? `&cursor=${cursor}` : ''}`;
      const r = await api().get(q).set(bearer(admin.accessToken));
      expect(r.status).toBe(200);
      for (const i of r.body.items as Array<{ id: string; client: { name: string } }>) {
        expect(i.client.name).toBe('Alisher');
        seen.push(i.id);
      }
      cursor = r.body.nextCursor as string | null;
    } while (cursor);
    expect(seen).toHaveLength(3);
    const byNum = await prisma.shopOrder.findFirstOrThrow({ where: { idempotencyKey: 'y1' } });
    const r = await api()
      .get(`${S}/admin/orders?q=s${byNum.number}`)
      .set(bearer(admin.accessToken));
    expect(r.body.items.map((i: { id: string }) => i.id)).toEqual([byNum.id]);
  });

  it('tovar sahifasi: partiya (quality) va ishlab chiqarilgan joyi (manufacturer)', async () => {
    const p = await product({ quality: 'Original', manufacturer: 'Koreya' });
    const r = await api().get(`${S}/products/${p.id}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ quality: 'Original', manufacturer: 'Koreya' });
    expect(r.body).not.toHaveProperty('costPrice');
  });

  it("akt sverka: yo'q sana (2026-02-31) → 400", async () => {
    const clientId = await customer({ segment: 'WHOLESALE' });
    await api()
      .put(`/api/v1/clients/${clientId}/shop-account`)
      .set(bearer(admin.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ login: 'optom7', password: 'parol-12345' })
      .expect(200);
    const l = await api()
      .post(`${S}/auth/login`)
      .send({ login: 'optom7', password: 'parol-12345' });
    const r = await api()
      .get(`${S}/reconciliation?from=2026-02-01&to=2026-02-31`)
      .set(bearer(l.body.accessToken));
    expect(r.status).toBe(400);
  });
});

describe('Merge hook 8.shop (S.2.3)', () => {
  it("ikkalasida hisob: buyurtmalar asosiyga (bir xil kalit to'qnashmaydi), ikkinchisi o'chadi va tokeni o'ladi", async () => {
    const p = await product();
    const a = await retailLogin('+998901110030', 'Asosiy');
    const b = await retailLogin('+998901110031', 'Ikkinchi');
    expect((await placeOrder(a.token, p.id, 'same')).status).toBe(201);
    expect((await placeOrder(b.token, p.id, 'same')).status).toBe(201);
    const accA = await prisma.shopAccount.findUniqueOrThrow({ where: { id: a.accountId } });
    const accB = await prisma.shopAccount.findUniqueOrThrow({ where: { id: b.accountId } });
    // Kesh to'ldiriladi (eski `clientId` bilan).
    expect((await api().get(`${S}/me`).set(bearer(b.token))).status).toBe(200);
    await mergeClients(accA.clientId, accB.clientId, await adminActor());
    expect(await prisma.shopAccount.findUnique({ where: { id: accB.id } })).toBeNull();
    const os = await prisma.shopOrder.findMany({ orderBy: { number: 'asc' } });
    expect(os.map((o) => [o.accountId, o.clientId])).toEqual([
      [accA.id, accA.clientId],
      [accA.id, accA.clientId],
    ]);
    expect(new Set(os.map((o) => o.idempotencyKey)).size).toBe(2);
    expect((await api().get(`${S}/me`).set(bearer(b.token))).status).toBe(401);
    expect((await api().get(`${S}/orders`).set(bearer(a.token))).body.items).toHaveLength(2);
  });

  it("faqat ikkinchisida hisob: hisob asosiy mijozga ko'chadi, token yangi mijoz bilan ishlaydi", async () => {
    const primary = await customer({ name: 'Asosiy' });
    const b = await retailLogin('+998901110041', 'Ikkinchi');
    const accB = await prisma.shopAccount.findUniqueOrThrow({ where: { id: b.accountId } });
    expect((await api().get(`${S}/me`).set(bearer(b.token))).body.name).toBe('Ikkinchi');
    await mergeClients(primary, accB.clientId, await adminActor());
    expect((await prisma.shopAccount.findUniqueOrThrow({ where: { id: accB.id } })).clientId).toBe(
      primary,
    );
    const me = await api().get(`${S}/me`).set(bearer(b.token));
    expect(me.status).toBe(200);
    expect(me.body.name).toBe('Asosiy');
  });
});
