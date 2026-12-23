import { randomUUID } from 'node:crypto';
import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin, waitFor, type LoggedIn } from '../../../test/helpers.js';
import {
  adminActor,
  customer,
  product,
  rate,
  seedSales,
  settings,
  startSalesTestWorkers,
} from '../../../test/sales.js';
import { registerSmsService, type SmsService } from '../../lib/sms.js';
import { prisma } from '../../lib/prisma.js';
import { orders } from '../sales/sales.contract.js';
import { registerShop } from './shop.listeners.js';

/** 8-modul: mobil do'kon (8.3, 8.10). */

let workers: Worker[] = [];
beforeAll(() => {
  registerShop();
  workers = startSalesTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});

const sent: Array<{ phone: string; text: string }> = [];
let skipReason: 'DAILY_LIMIT' | null = null;
const fakeSms: SmsService = {
  // Tarmoqqa chiqmaydigan soxta (6.4.9: sandbox'da faqat shunday xizmat chaqiriladi).
  sandboxSafe: true,
  isConnected: () => Promise.resolve(true),
  sendAutomated: (_kind, input) => {
    if (skipReason) return Promise.resolve({ status: 'SKIPPED', reason: skipReason });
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
  skipReason = null;
  registerSmsService(fakeSms);
});
afterEach(() => {
  registerSmsService(null);
});

const S = '/api/v1/shop';
const lastCode = () => /(\d{4})/.exec(sent.at(-1)!.text)![1]!;
const srtOf = (r: { headers: Record<string, unknown> }) =>
  ((r.headers['set-cookie'] as string[] | undefined) ?? [])
    .find((c) => c.startsWith('srt='))
    ?.split(';')[0];

async function retailLogin(phone = '+998901112233', name = 'Ali') {
  expect((await api().post(`${S}/auth/otp/request`).send({ phone })).status).toBe(204);
  const r = await api().post(`${S}/auth/otp/verify`).send({ phone, code: lastCode(), name });
  expect(r.status).toBe(200);
  return { token: r.body.accessToken as string, account: r.body.account, cookie: srtOf(r)! };
}

async function wholesaleAccount(login = 'optom1', password = 'parol-12345') {
  const clientId = await customer({ segment: 'WHOLESALE', name: 'Optomchi' });
  const r = await api()
    .put(`/api/v1/clients/${clientId}/shop-account`)
    .set(bearer(admin.accessToken))
    .set('X-Segment', 'WHOLESALE')
    .send({ login, password });
  expect(r.status).toBe(200);
  return { clientId, login, password };
}

describe("O'chiq do'kon (8.3)", () => {
  it("shop.enabled=false → hamma yo'l 404 SHOP_DISABLED, config esa { enabled:false }", async () => {
    await settings({ 'shop.enabled': false });
    expect((await api().get(`${S}/config`)).body).toEqual({ enabled: false });
    for (const [m, p] of [
      ['get', '/products'],
      ['post', '/auth/otp/request'],
      ['get', '/admin/orders'],
      ['get', '/cart'],
    ] as const) {
      const r = await api()[m](`${S}${p}`).set(bearer(admin.accessToken)).send({});
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe('SHOP_DISABLED');
    }
    await settings({ 'shop.enabled': true });
    const c = await api().get(`${S}/config`);
    expect(c.body).toMatchObject({ enabled: true, testMode: true, currency: 'UZS' });
    expect(c.body.deliveryMethods.map((m: { code: string }) => m.code)).toEqual([
      'PICKUP',
      'CITY',
      'REGION',
    ]);
  });
});

describe('Kirish (8.3.2)', () => {
  it("SMS kod: ism so'raladi (kod sarflanmaydi), keyin hisob va mijoz yaratiladi; kod bir marta", async () => {
    const phone = '90 111 22 33';
    expect((await api().post(`${S}/auth/otp/request`).send({ phone })).status).toBe(204);
    expect(sent[0]!.phone).toBe('+998901112233');
    const code = lastCode();
    const wrong = await api()
      .post(`${S}/auth/otp/verify`)
      .send({ phone, code: code === '0000' ? '1111' : '0000' });
    expect(wrong.body.error.code).toBe('SHOP_OTP_INVALID');
    const noName = await api().post(`${S}/auth/otp/verify`).send({ phone, code });
    expect(noName.status).toBe(409);
    expect(noName.body.error.code).toBe('SHOP_NAME_REQUIRED');
    const ok = await api().post(`${S}/auth/otp/verify`).send({ phone, code, name: 'Ali' });
    expect(ok.status).toBe(200);
    expect(ok.body.account).toMatchObject({ kind: 'RETAIL', name: 'Ali', phone: '+998901112233' });
    expect(srtOf(ok)).toBeDefined();
    const again = await api().post(`${S}/auth/otp/verify`).send({ phone, code, name: 'Ali' });
    expect(again.body.error.code).toBe('SHOP_OTP_INVALID');
    const acc = await prisma.shopAccount.findUniqueOrThrow({ where: { id: ok.body.account.id } });
    const client = await prisma.client.findUniqueOrThrow({ where: { id: acc.clientId } });
    expect(client.segment).toBe('RETAIL');
    const src = await prisma.leadSource.findFirstOrThrow({
      where: { type: 'MOBILE_APP', segment: 'RETAIL' },
    });
    expect(src.name).toBe('Ilovada yangi mijoz');
  });

  it("mavjud RETAIL mijoz telefoni bilan kirsa o'sha mijozga ulanadi", async () => {
    const clientId = await customer({ name: 'Eski' });
    const phone = (await prisma.clientPhone.findFirstOrThrow({ where: { clientId } })).e164;
    const r = await retailLogin(phone, 'Yangi ism');
    const acc = await prisma.shopAccount.findUniqueOrThrow({ where: { id: r.account.id } });
    expect(acc.clientId).toBe(clientId);
    expect(await prisma.client.count({ where: { segment: 'RETAIL' } })).toBe(1);
  });

  it("limitlar: daqiqada 1 SMS → 429 Retry-After; 5 noto'g'ri → kod bekor (429 SHOP_OTP_LOCKED)", async () => {
    const phone = '+998901112244';
    await api().post(`${S}/auth/otp/request`).send({ phone }).expect(204);
    const r = await api().post(`${S}/auth/otp/request`).send({ phone });
    expect(r.status).toBe(429);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    const code = lastCode();
    const bad = code === '0000' ? '1111' : '0000';
    for (let i = 0; i < 4; i++) {
      expect((await api().post(`${S}/auth/otp/verify`).send({ phone, code: bad })).status).toBe(
        400,
      );
    }
    const locked = await api().post(`${S}/auth/otp/verify`).send({ phone, code: bad });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('SHOP_OTP_LOCKED');
    expect(
      (await api().post(`${S}/auth/otp/verify`).send({ phone, code, name: 'X' })).body.error.code,
    ).toBe('SHOP_OTP_INVALID');
  });

  it('SMS SKIPPED (ulanmagan emas) → 503 SHOP_SMS_UNAVAILABLE; ulanmagan (test muhiti) → kod logga, 204', async () => {
    skipReason = 'DAILY_LIMIT';
    const r = await api().post(`${S}/auth/otp/request`).send({ phone: '+998901112255' });
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('SHOP_SMS_UNAVAILABLE');
    registerSmsService(null);
    expect(
      (await api().post(`${S}/auth/otp/request`).send({ phone: '+998901112266' })).status,
    ).toBe(204);
  });

  it("xodim tokeni do'kon yo'lida ishlamaydi, mijoz tokeni xodim yo'lida ishlamaydi", async () => {
    const { token } = await retailLogin();
    expect((await api().get(`${S}/me`).set(bearer(admin.accessToken))).status).toBe(401);
    expect((await api().get('/api/v1/clients').set(bearer(token))).status).toBe(401);
    expect((await api().get(`${S}/admin/orders`).set(bearer(token))).status).toBe(401);
    expect((await api().get(`${S}/me`)).body.error.code).toBe('SHOP_AUTH_REQUIRED');
  });

  it('refresh rotatsiyasi va logout', async () => {
    const { cookie } = await retailLogin();
    const r1 = await api().post(`${S}/auth/refresh`).set('Cookie', cookie);
    expect(r1.status).toBe(200);
    const next = srtOf(r1)!;
    expect(next).not.toBe(cookie);
    // 10 soniya ichida eski cookie — faqat access token.
    expect((await api().post(`${S}/auth/refresh`).set('Cookie', cookie)).status).toBe(200);
    await api().post(`${S}/auth/logout`).set('Cookie', next).expect(204);
    expect((await api().post(`${S}/auth/refresh`).set('Cookie', next)).status).toBe(401);
  });

  it("optom: login/parol, xato doim 401, blok → 403 va eski token o'ladi; dona mijozga hisob 400; login band 409", async () => {
    const w = await wholesaleAccount();
    const bad = await api()
      .post(`${S}/auth/login`)
      .send({ login: 'optom1', password: 'notogri-123' });
    expect(bad.body.error.code).toBe('SHOP_INVALID_CREDENTIALS');
    expect((await api().post(`${S}/auth/login`).send({ login: 'yoq', password: 'x' })).status).toBe(
      401,
    );
    const ok = await api().post(`${S}/auth/login`).send({ login: 'OPTOM1', password: w.password });
    expect(ok.status).toBe(200);
    expect(ok.body.account.kind).toBe('WHOLESALE');
    expect((await api().get(`${S}/me`).set(bearer(ok.body.accessToken))).status).toBe(200);
    await api()
      .put(`/api/v1/clients/${w.clientId}/shop-account`)
      .set(bearer(admin.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ login: 'optom1', isBlocked: true })
      .expect(200);
    expect((await api().get(`${S}/me`).set(bearer(ok.body.accessToken))).status).toBe(401);
    const blocked = await api()
      .post(`${S}/auth/login`)
      .send({ login: 'optom1', password: w.password });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('SHOP_ACCOUNT_BLOCKED');
    const retail = await customer();
    const r = await api()
      .put(`/api/v1/clients/${retail}/shop-account`)
      .set(bearer(admin.accessToken))
      .send({ login: 'dona1', password: 'parol-12345' });
    expect(r.body.error.code).toBe('SHOP_ACCOUNT_SEGMENT_INVALID');
    const other = await customer({ segment: 'WHOLESALE' });
    const taken = await api()
      .put(`/api/v1/clients/${other}/shop-account`)
      .set(bearer(admin.accessToken))
      .set('X-Segment', 'WHOLESALE')
      .send({ login: 'Optom1', password: 'parol-12345' });
    expect(taken.body.error.code).toBe('SHOP_LOGIN_TAKEN');
    const op = await createAndLogin('OPERATOR');
    expect(
      (await api().get(`/api/v1/clients/${w.clientId}/shop-account`).set(bearer(op.accessToken)))
        .status,
    ).toBe(403);
    const g = await api()
      .get(`/api/v1/clients/${w.clientId}/shop-account`)
      .set(bearer(admin.accessToken))
      .set('X-Segment', 'WHOLESALE');
    expect(g.body).toMatchObject({ login: 'optom1', isBlocked: true });
    expect(g.body).not.toHaveProperty('passwordHash');
  });
});

describe('Katalog (8.3.3)', () => {
  it("mehmon: narx 100 so'mga yaxlitlangan, eski narx, qoldiq so'z bilan; optom: dollar va aniq son", async () => {
    await rate('12500');
    const a = await product({
      name: 'Kolodka Cobalt',
      retailPrice: '123449',
      retailSalePrice: '110060',
      wholesalePriceUsd: '8.5',
      stock: '10',
      imageUrl: 'https://x.uz/a.png',
    });
    await product({ name: 'Kolodka Nexia', retailPrice: '50000', stock: '2' });
    await product({ name: 'Kolodka Spark', retailPrice: '50000' });
    await product({ name: 'Kolodka yashirin', isHidden: true });
    const g = await api().get(`${S}/products?q=kolodka`);
    expect(g.status).toBe(200);
    expect(g.headers['cache-control']).toBe('public, max-age=60');
    expect(g.headers.etag).toBeDefined();
    const byName = new Map(g.body.items.map((i: { name: string }) => [i.name, i]));
    expect(byName.size).toBe(3);
    expect(byName.get('Kolodka Cobalt')).toMatchObject({
      priceUzs: '110100.00',
      oldPriceUzs: '123400.00',
      stock: 'IN_STOCK',
    });
    expect(byName.get('Kolodka Nexia')).toMatchObject({ stock: 'LOW' });
    expect(byName.get('Kolodka Spark')).toMatchObject({ stock: 'ON_ORDER' });
    expect(JSON.stringify(g.body)).not.toMatch(/costPrice|available/);
    const w = await wholesaleAccount();
    const login = await api()
      .post(`${S}/auth/login`)
      .send({ login: w.login, password: w.password });
    const ws = await api().get(`${S}/products/${a.id}`).set(bearer(login.body.accessToken));
    expect(ws.headers['cache-control']).toBe('private, max-age=60');
    expect(ws.body).toMatchObject({ priceUsd: '8.50', priceUzs: '106250.00', available: '10' });
    expect(ws.body).not.toHaveProperty('stock');
    const home = await api().get(`${S}/home`);
    expect(home.body.featured.map((f: { name: string }) => f.name)).toEqual(['Kolodka Cobalt']);
    expect((await api().get(`${S}/products/${randomUUID()}`)).status).toBe(404);
  });

  it("bannerlar: admin yaratadi, mehmon ko'radi; operator 403; 3 MB dan katta rasm 413", async () => {
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 20, height: 10, channels: 3, background: '#fff' } })
      .png()
      .toBuffer();
    const op = await createAndLogin('OPERATOR');
    expect(
      (
        await api()
          .post(`${S}/admin/banners/image`)
          .set(bearer(op.accessToken))
          .attach('file', png, 'b.png')
      ).status,
    ).toBe(403);
    const big = await api()
      .post(`${S}/admin/banners/image`)
      .set(bearer(admin.accessToken))
      .attach('file', Buffer.alloc(3 * 1024 * 1024 + 1, 1), 'b.png');
    expect(big.status).toBe(413);
    const img = await api()
      .post(`${S}/admin/banners/image`)
      .set(bearer(admin.accessToken))
      .attach('file', png, 'b.png');
    expect(img.status).toBe(201);
    const b = await api()
      .post(`${S}/admin/banners`)
      .set(bearer(admin.accessToken))
      .send({ imageFileId: img.body.fileId, title: 'Aksiya', query: 'kolodka' });
    expect(b.status).toBe(201);
    await api()
      .post(`${S}/admin/banners`)
      .set(bearer(admin.accessToken))
      .send({ imageFileId: img.body.fileId, isActive: false })
      .expect(201);
    const pub = await api().get(`${S}/banners`);
    expect(pub.body.items).toEqual([
      {
        id: b.body.id,
        imageUrl: `/api/public/files/${img.body.fileId}`,
        title: 'Aksiya',
        query: 'kolodka',
      },
    ]);
    expect((await api().get(pub.body.items[0].imageUrl)).status).toBe(200);
    await api()
      .delete(`${S}/admin/banners/${b.body.id}`)
      .set(bearer(admin.accessToken))
      .expect(204);
    expect((await api().get(`${S}/banners`)).body.items).toEqual([]);
  });
});

describe('Savatcha va buyurtma (8.3.4, 8.3.5)', () => {
  it("savatcha: takror qo'shiladi, yashirin tashlanadi; buyurtma narx nusxasi bilan, 4-modul buyurtmasi isTest, lid va bildirishnoma", async () => {
    const p1 = await product({ name: 'Disk', retailPrice: '100050' });
    const p2 = await product({ name: 'Yashirin', isHidden: true });
    const opRetail = await createAndLogin('OPERATOR');
    const { token } = await retailLogin();
    const t = bearer(token);
    const cart = await api()
      .put(`${S}/cart`)
      .set(t)
      .send({
        items: [
          { productId: p1.id, qty: 1 },
          { productId: p1.id, qty: 2 },
          { productId: p2.id, qty: 1 },
        ],
      });
    expect(cart.body).toMatchObject({
      items: [{ id: p1.id, qty: 3, priceUzs: '100100.00', stock: 'ON_ORDER' }],
      totalUzs: '300300.00',
    });
    const noKey = await api()
      .post(`${S}/orders`)
      .set(t)
      .send({ delivery: { method: 'PICKUP' } });
    expect(noKey.status).toBe(400);
    const noAddr = await api()
      .post(`${S}/orders`)
      .set(t)
      .set('Idempotency-Key', 'k0')
      .send({ delivery: { method: 'CITY' } });
    expect(noAddr.body.error.code).toBe('SHOP_ADDRESS_REQUIRED');
    const [a, b] = await Promise.all([
      api()
        .post(`${S}/orders`)
        .set(t)
        .set('Idempotency-Key', 'k1')
        .send({ delivery: { method: 'CITY', address: 'Chilonzor 1' } }),
      api()
        .post(`${S}/orders`)
        .set(t)
        .set('Idempotency-Key', 'k1')
        .send({ delivery: { method: 'CITY', address: 'Chilonzor 1' } }),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.body).toEqual({
      id: b.body.id,
      number: expect.stringMatching(/^S\d+$/),
      status: 'NEW',
      messageCode: 'SHOP_ORDER_ACCEPTED',
    });
    expect(await prisma.shopOrder.count()).toBe(1);
    const so = await prisma.shopOrder.findUniqueOrThrow({ where: { id: a.body.id } });
    expect(so.totalUzs.toFixed(2)).toBe('300300.00');
    expect(so.items).toEqual([
      { productId: p1.id, name: 'Disk', catalogNumber: null, qty: 3, unitPriceUzs: '100100.00' },
    ]);
    const ord = await prisma.order.findUniqueOrThrow({ where: { id: so.orderId } });
    expect(ord.isTest).toBe(true);
    expect(ord.totalUzs.toFixed(2)).toBe('300300.00');
    expect((await api().get(`${S}/cart`).set(t)).body.items).toEqual([]);
    const empty = await api()
      .post(`${S}/orders`)
      .set(t)
      .set('Idempotency-Key', 'k2')
      .send({ delivery: { method: 'PICKUP' } });
    expect(empty.body.error.code).toBe('SHOP_CART_EMPTY');
    await waitFor(
      async () =>
        (await prisma.notification.count({
          where: { type: 'SHOP_ORDER_CREATED', userId: opRetail.user.id },
        })) === 1,
    );
    await waitFor(
      async () =>
        !!(await prisma.leadSource.findFirst({
          where: { type: 'MOBILE_APP', name: 'Ilovadan buyurtma' },
        })),
    );
    const mine = await api().get(`${S}/orders`).set(t);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0]).toMatchObject({
      status: 'NEW',
      totalUzs: '300300.00',
      delivery: { method: 'CITY', address: 'Chilonzor 1' },
    });
  });

  it('soatiga buyurtma limiti → 429; boshqa mijoz buyurtmasi 404', async () => {
    await settings({ 'shop.orderLimitPerHour': 1 });
    const p = await product();
    const { token } = await retailLogin();
    const t = bearer(token);
    const put = () =>
      api()
        .put(`${S}/cart`)
        .set(t)
        .send({ items: [{ productId: p.id, qty: 1 }] });
    await put();
    const o = await api()
      .post(`${S}/orders`)
      .set(t)
      .set('Idempotency-Key', 'a')
      .send({ delivery: { method: 'PICKUP' } });
    expect(o.status).toBe(201);
    await put();
    const r = await api()
      .post(`${S}/orders`)
      .set(t)
      .set('Idempotency-Key', 'b')
      .send({ delivery: { method: 'PICKUP' } });
    expect(r.status).toBe(429);
    const other = await retailLogin('+998901119999', 'Vali');
    expect((await api().get(`${S}/orders/${o.body.id}`).set(bearer(other.token))).status).toBe(404);
  });

  it("mijoz NEW buyurtmani bekor qiladi (4-modul ham); CONFIRMED dan keyin 409 contactPhone; noto'g'ri o'tish 409", async () => {
    await settings({ 'shop.contacts': { phone: '+998712000000', telegram: null } });
    const p = await product();
    const { token } = await retailLogin();
    const t = bearer(token);
    const mk = async (key: string) => {
      await api()
        .put(`${S}/cart`)
        .set(t)
        .send({ items: [{ productId: p.id, qty: 1 }] });
      return (
        await api()
          .post(`${S}/orders`)
          .set(t)
          .set('Idempotency-Key', key)
          .send({ delivery: { method: 'PICKUP' } })
      ).body.id as string;
    };
    const o1 = await mk('x1');
    const c = await api().post(`${S}/orders/${o1}/cancel`).set(t);
    expect(c.status).toBe(200);
    expect(c.body.status).toBe('CANCELLED');
    const so1 = await prisma.shopOrder.findUniqueOrThrow({ where: { id: o1 } });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: so1.orderId } })).status).toBe(
      'CANCELLED',
    );

    const o2 = await mk('x2');
    const a = bearer(admin.accessToken);
    const bad = await api()
      .patch(`${S}/admin/orders/${o2}/status`)
      .set(a)
      .send({ status: 'SHIPPED', version: 0 });
    expect(bad.status).toBe(409);
    expect(bad.body.error.code).toBe('SHOP_ORDER_INVALID_TRANSITION');
    const ok = await api()
      .patch(`${S}/admin/orders/${o2}/status`)
      .set(a)
      .send({ status: 'CONFIRMED', version: 0 });
    expect(ok.body).toMatchObject({ status: 'CONFIRMED', version: 1 });
    expect(
      (
        await api()
          .patch(`${S}/admin/orders/${o2}/status`)
          .set(a)
          .send({ status: 'READY', version: 0 })
      ).status,
    ).toBe(409);
    const no = await api().post(`${S}/orders/${o2}/cancel`).set(t);
    expect(no.status).toBe(409);
    expect(no.body.error).toMatchObject({
      code: 'SHOP_ORDER_CANNOT_CANCEL',
      details: { contactPhone: '+998712000000' },
    });
    const list = await api().get(`${S}/admin/orders?status=CONFIRMED`).set(a);
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([o2]);
    expect(list.body.items[0]).toMatchObject({ isTest: true, client: { name: 'Ali' } });
    expect((await api().get(`${S}/admin/orders`)).status).toBe(401);
    expect(
      (
        await api()
          .patch(`${S}/admin/orders/${o2}/status`)
          .set(a)
          .send({ status: 'NOPE', version: 1 })
      ).status,
    ).toBe(400);

    // 4-modulda bekor qilinsa → CANCELLED.
    const so2 = await prisma.shopOrder.findUniqueOrThrow({ where: { id: o2 } });
    await orders.cancel(so2.orderId, { reason: 'test' }, await adminActor());
    await waitFor(
      async () =>
        (await prisma.shopOrder.findUniqueOrThrow({ where: { id: o2 } })).status === 'CANCELLED',
    );
  });
});

describe('Kabinet (8.3.6)', () => {
  it('ism va manzil, telefon almashtirish kod bilan; dona mijozga balans 403, optomga balans va akt sverka', async () => {
    const { token } = await retailLogin();
    const t = bearer(token);
    const p = await api()
      .patch(`${S}/me`)
      .set(t)
      .send({ name: 'Ali Valiyev', address: 'Yunusobod' });
    expect(p.body).toMatchObject({ name: 'Ali Valiyev', address: 'Yunusobod', kind: 'RETAIL' });
    await api().post(`${S}/me/phone/otp`).set(t).send({ phone: '+998935554433' }).expect(204);
    const v = await api()
      .post(`${S}/me/phone/verify`)
      .set(t)
      .send({ phone: '+998935554433', code: lastCode() });
    expect(v.status).toBe(200);
    expect(v.body.phone).toBe('+998935554433');
    expect((await api().get(`${S}/balance`).set(t)).status).toBe(403);
    expect((await api().get(`${S}/reconciliation`).set(t)).status).toBe(403);
    const w = await wholesaleAccount();
    const wl = await api().post(`${S}/auth/login`).send({ login: w.login, password: w.password });
    const wt = bearer(wl.body.accessToken);
    const bal = await api().get(`${S}/balance`).set(wt);
    expect(bal.status).toBe(200);
    expect(bal.body).toHaveProperty('balanceUzs');
    expect(bal.body).not.toHaveProperty('source');
    const rec = await api().get(`${S}/reconciliation`).set(wt);
    expect(rec.body).toMatchObject({
      rows: [],
      openingBalanceUzs: '0.00',
      closingBalanceUzs: '0.00',
    });
    expect(rec.body.from.endsWith('-01')).toBe(true);
    expect(
      (await api().get(`${S}/reconciliation?from=2025-01-01&to=2026-06-01`).set(wt)).status,
    ).toBe(400);
  });

  it('optom: qoldiq manfiy — qarz; akt sverka 8.3.6 shaklida (OPENING, PURCHASE, ishorali summa)', async () => {
    const p = await product({ name: 'Optom disk', retailPrice: '100000', wholesalePriceUsd: '10' });
    const w = await wholesaleAccount('optom2');
    const wl = await api().post(`${S}/auth/login`).send({ login: w.login, password: w.password });
    const wt = bearer(wl.body.accessToken);
    await settings({ 'shop.testMode': false });
    expect(
      (
        await api()
          .put(`${S}/cart`)
          .set(wt)
          .send({ items: [{ productId: p.id, qty: 2 }] })
      ).status,
    ).toBe(200);
    const o = await api()
      .post(`${S}/orders`)
      .set(wt)
      .set('Idempotency-Key', 'rec-1')
      .send({ delivery: { method: 'PICKUP' } });
    expect(o.status).toBe(201);
    const bal = await api().get(`${S}/balance`).set(wt);
    expect(bal.status).toBe(200);
    expect(bal.body.balanceUzs.startsWith('-')).toBe(true);
    const rec = await api().get(`${S}/reconciliation`).set(wt);
    expect(rec.status).toBe(200);
    expect(rec.body.rows.map((r: { docType: string }) => r.docType)).toEqual([
      'OPENING',
      'PURCHASE',
    ]);
    const buy = rec.body.rows[1];
    expect(buy.amountUzs.startsWith('-')).toBe(true);
    expect(buy.balanceUzs).toBe(rec.body.closingBalanceUzs);
    expect(buy.docNumber).toMatch(/\d+$/);
    expect(buy.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const home = await api().get(`${S}/home`);
    expect(home.body).toHaveProperty('brands');
    expect(home.body).toHaveProperty('qualities');
  });
});
