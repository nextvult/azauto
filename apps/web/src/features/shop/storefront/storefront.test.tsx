import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { resetForTests as resetClient, setShopToken, shopApi } from '@/api/shopClient';
import { storage } from '@/lib/storage';
import { apiError, createTestQueryClient, http, HttpResponse, server, TestI18n } from '@/test';
import { resetForTests as resetCart } from './cart';
import { resetForTests as resetNotice } from './notice';
import { ShopApp } from './ShopApp';
import {
  createShopHandlers,
  makeShopCart,
  makeShopConfig,
  makeShopHome,
  makeShopMe,
  makeShopOrder,
  makeShopProduct,
  ORDER_ID,
  PRODUCT_ID,
  PRODUCT_ID_2,
  SHOP,
} from './testing/handlers';

function renderShop(path = '/shop-app') {
  window.history.pushState(null, '', path);
  const user = userEvent.setup();
  const qc = createTestQueryClient();
  const utils = render(
    <TestI18n>
      <QueryClientProvider client={qc}>
        <ShopApp />
      </QueryClientProvider>
    </TestI18n>,
  );
  return { user, qc, ...utils };
}

afterEach(() => {
  resetClient();
  resetCart();
  resetNotice();
  window.history.pushState(null, '', '/');
});

describe('Do‘kon: holatlar (8.3.1)', () => {
  it('shop.enabled=false — bitta qator', async () => {
    server.use(...createShopHandlers({ config: { enabled: false } }));
    renderShop();
    expect(
      await screen.findByText('Do‘kon vaqtincha ishlamayapti'.replace('‘', "'")),
    ).toBeInTheDocument();
  });

  it('testMode — «sinov» belgisi; bosh sahifa: tavsiya, narx so‘mda, qoldiq so‘z bilan', async () => {
    server.use(
      ...createShopHandlers({
        config: makeShopConfig({ testMode: true }),
        home: makeShopHome({
          featured: [makeShopProduct({ oldPriceUzs: '50000.00', stock: 'LOW' })],
        }),
      }),
    );
    renderShop();
    expect(await screen.findByText('sinov')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Tavsiya etamiz' })).toBeInTheDocument();
    const card = screen.getByRole('article', { name: 'Moy filtri' });
    expect(within(card).getByText(/45\s000/)).toBeInTheDocument();
    expect(within(card).getByLabelText('Eski narx')).toHaveTextContent(/50\s000/);
    expect(within(card).getByText('Kam qoldi')).toBeInTheDocument();
    expect(within(card).queryByText(/Omborda/)).not.toBeInTheDocument();
  });

  it('optom: dollar narx, so‘mdagi taxmini va aniq qoldiq', async () => {
    server.use(
      ...createShopHandlers({
        me: makeShopMe({ kind: 'WHOLESALE', phone: null }),
        home: makeShopHome({
          featured: [
            makeShopProduct({
              priceUsd: '10.00',
              priceUzs: '128000.00',
              available: '7.000',
              stock: undefined,
            }),
          ],
        }),
      }),
    );
    renderShop();
    const card = await screen.findByRole('article', { name: 'Moy filtri' });
    await waitFor(() => expect(within(card).getByText('Omborda: 7')).toBeInTheDocument());
    expect(within(card).getByText(/^10\s\$$/)).toBeInTheDocument();
    expect(within(card).getByText(/≈\s*128\s000/)).toBeInTheDocument();
  });

  it('401 SHOP_AUTH_REQUIRED — «Buyurtmalaringizni ko‘rish uchun kiring»', async () => {
    server.use(...createShopHandlers());
    renderShop('/shop-app/orders');
    expect(await screen.findByText("Buyurtmalaringizni ko'rish uchun kiring")).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Kirish' }).length).toBeGreaterThan(0);
  });
});

describe('shopClient (8.3.8)', () => {
  it('401 AUTH_TOKEN_EXPIRED → bitta refresh va qayta so‘rov; refresh xatosi — mehmon', async () => {
    let refreshes = 0;
    server.use(
      http.post(`${SHOP}/auth/refresh`, () => {
        refreshes += 1;
        return HttpResponse.json({ accessToken: 'new', expiresIn: 900 });
      }),
      http.get(`${SHOP}/me`, ({ request }) =>
        request.headers.get('Authorization') === 'Bearer new'
          ? HttpResponse.json(makeShopMe())
          : apiError(401, 'AUTH_TOKEN_EXPIRED'),
      ),
    );
    setShopToken('old');
    const [a, b] = await Promise.all([shopApi.get('/me'), shopApi.get('/me')]);
    expect(a).toMatchObject({ id: makeShopMe().id });
    expect(b).toMatchObject({ id: makeShopMe().id });
    expect(refreshes).toBe(1);

    server.use(
      http.post(`${SHOP}/auth/refresh`, () => apiError(401, 'SHOP_AUTH_REQUIRED')),
      http.get(`${SHOP}/me`, () => apiError(401, 'AUTH_TOKEN_EXPIRED')),
    );
    setShopToken('stale');
    await expect(shopApi.get('/me')).rejects.toMatchObject({ code: 'SHOP_AUTH_REQUIRED' });
    const { getShopToken } = await import('@/api/shopClient');
    expect(getShopToken()).toBeNull();
  });
});

describe('Kirish (8.3.2)', () => {
  it('OTP: 409 SHOP_NAME_REQUIRED — ism so‘raladi va o‘sha kod bilan qayta yuboriladi', async () => {
    const verifyBodies: unknown[] = [];
    server.use(
      http.post(`${SHOP}/auth/otp/request`, () => new HttpResponse(null, { status: 204 })),
      http.post(`${SHOP}/auth/otp/verify`, async ({ request }) => {
        const body = (await request.json()) as { name?: string };
        verifyBodies.push(body);
        if (!body.name) return apiError(409, 'SHOP_NAME_REQUIRED');
        return HttpResponse.json({ accessToken: 'tok', expiresIn: 900 });
      }),
      http.get(`${SHOP}/me`, () => HttpResponse.json(makeShopMe())),
      ...createShopHandlers(),
    );
    const { user } = renderShop('/shop-app/login');
    const phone = await screen.findByLabelText(/^Telefon/);
    await user.clear(phone);
    await user.type(phone, '+998901234567');
    await user.click(screen.getByRole('button', { name: 'Kod olish' }));
    await user.type(await screen.findByLabelText(/^SMS kod/), '1234');
    await user.click(screen.getByRole('button', { name: 'Kirish' }));
    const name = await screen.findByLabelText(/^Ism/);
    await user.type(name, 'Vali');
    await user.click(screen.getByRole('button', { name: 'Kirish' }));
    await waitFor(() => expect(verifyBodies).toHaveLength(2));
    expect(verifyBodies[0]).toMatchObject({ phone: '+998901234567', code: '1234' });
    expect(verifyBodies[1]).toMatchObject({ phone: '+998901234567', code: '1234', name: 'Vali' });
    expect(await screen.findByRole('link', { name: 'Kabinet' })).toBeInTheDocument();
  });

  it('optom: noto‘g‘ri parol — xato kodi matni', async () => {
    server.use(
      http.post(`${SHOP}/auth/login`, () => apiError(401, 'SHOP_INVALID_CREDENTIALS')),
      ...createShopHandlers(),
    );
    const { user } = renderShop('/shop-app/login');
    await user.click(await screen.findByRole('tab', { name: 'Optom mijoz' }));
    await user.type(screen.getByLabelText(/^Login/), 'optom1');
    await user.type(screen.getByLabelText(/^Parol/), 'secret');
    await user.click(screen.getByRole('button', { name: 'Kirish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Login yoki parol noto'g'ri");
  });

  it('mehmon savatchasi kirgach serverdagiga qo‘shiladi (PUT /shop/cart)', async () => {
    storage.set('shopCart', [
      { productId: PRODUCT_ID, qty: 2 },
      { productId: PRODUCT_ID_2, qty: 1 },
    ]);
    let put: unknown = null;
    let serverCart = makeShopCart([{ id: PRODUCT_ID, qty: 1 }]);
    server.use(
      http.post(`${SHOP}/auth/login`, () =>
        HttpResponse.json({ accessToken: 'tok', expiresIn: 900 }),
      ),
      http.get(`${SHOP}/me`, () => HttpResponse.json(makeShopMe({ kind: 'WHOLESALE' }))),
      http.get(`${SHOP}/cart`, () => HttpResponse.json(serverCart)),
      http.put(`${SHOP}/cart`, async ({ request }) => {
        put = await request.json();
        serverCart = makeShopCart([
          { id: PRODUCT_ID, qty: 3 },
          { id: PRODUCT_ID_2, qty: 1 },
        ]);
        return HttpResponse.json(serverCart);
      }),
      ...createShopHandlers(),
    );
    const { user } = renderShop('/shop-app/login?next=cart');
    await user.click(await screen.findByRole('tab', { name: 'Optom mijoz' }));
    await user.type(screen.getByLabelText(/^Login/), 'optom1');
    await user.type(screen.getByLabelText(/^Parol/), 'secret');
    await user.click(screen.getByRole('button', { name: 'Kirish' }));
    await waitFor(() =>
      expect(put).toEqual({
        items: [
          { productId: PRODUCT_ID, qty: 3 },
          { productId: PRODUCT_ID_2, qty: 1 },
        ],
      }),
    );
    expect(storage.get('shopCart')).toBeNull();
    expect(await screen.findByRole('link', { name: 'Havo filtri' })).toBeInTheDocument();
  });
});

describe('Buyurtma (8.3.5)', () => {
  it('tarmoq xatosidan keyin qayta urinish — o‘sha Idempotency-Key; 201 — messageCode matni', async () => {
    const keys: Array<string | null> = [];
    let calls = 0;
    server.use(
      http.get(`${SHOP}/cart`, () => HttpResponse.json(makeShopCart([{ id: PRODUCT_ID, qty: 1 }]))),
      http.post(`${SHOP}/orders`, async ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'));
        calls += 1;
        if (calls === 1) return HttpResponse.error();
        expect(await request.json()).toEqual({ delivery: { method: 'PICKUP' }, comment: 'Tezroq' });
        return HttpResponse.json(
          { id: ORDER_ID, number: '1001', status: 'NEW', messageCode: 'SHOP_ORDER_ACCEPTED' },
          { status: 201 },
        );
      }),
      ...createShopHandlers({ me: makeShopMe() }),
    );
    const { user } = renderShop('/shop-app/checkout');
    expect(await screen.findByText('Qanday olasiz?')).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Izoh/), 'Tezroq');
    await user.click(screen.getByRole('button', { name: 'Buyurtmani yuborish' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buyurtmani yuborish' }));
    expect(
      await screen.findByText("Buyurtma qabul qilindi. Tez orada bog'lanamiz."),
    ).toBeInTheDocument();
    expect(screen.getByText('Buyurtma №1001')).toBeInTheDocument();
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it('manzil talab qiladigan usul — manzilsiz yuborilmaydi', async () => {
    let posted = false;
    server.use(
      http.get(`${SHOP}/cart`, () => HttpResponse.json(makeShopCart([{ id: PRODUCT_ID, qty: 1 }]))),
      http.post(`${SHOP}/orders`, () => {
        posted = true;
        return apiError(400, 'SHOP_ADDRESS_REQUIRED');
      }),
      ...createShopHandlers({ me: makeShopMe() }),
    );
    const { user } = renderShop('/shop-app/checkout');
    await user.click(await screen.findByRole('radio', { name: 'Kuryer' }));
    await user.click(screen.getByRole('button', { name: 'Buyurtmani yuborish' }));
    expect(await screen.findByText('Manzilni kiriting')).toBeInTheDocument();
    expect(posted).toBe(false);
  });

  it('bekor qilish: 409 SHOP_ORDER_CANNOT_CANCEL — «qo‘ng‘iroq qiling» va telefon', async () => {
    server.use(
      http.get(`${SHOP}/orders/:id`, () => HttpResponse.json(makeShopOrder())),
      http.post(`${SHOP}/orders/:id/cancel`, () =>
        apiError(409, 'SHOP_ORDER_CANNOT_CANCEL', { contactPhone: '+998907778899' }),
      ),
      ...createShopHandlers({ me: makeShopMe() }),
    );
    const { user } = renderShop(`/shop-app/orders/${ORDER_ID}`);
    await user.click(await screen.findByRole('button', { name: 'Bekor qilish' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("qo'ng'iroq qiling");
    expect(within(alert).getByRole('link', { name: '+998907778899' })).toHaveAttribute(
      'href',
      'tel:+998907778899',
    );
  });
});

describe('Kabinet (8.3.6)', () => {
  it('optom: manfiy qoldiq — qarz; akt sverka bo‘sh — bo‘sh holat', async () => {
    server.use(
      http.get(`${SHOP}/balance`, () => HttpResponse.json({ balanceUzs: '-150000.00' })),
      http.get(`${SHOP}/reconciliation`, () =>
        HttpResponse.json({
          from: '2026-12-01',
          to: '2026-12-23',
          openingBalanceUzs: '0.00',
          rows: [],
          closingBalanceUzs: '0.00',
        }),
      ),
      ...createShopHandlers({ me: makeShopMe({ kind: 'WHOLESALE', phone: null }) }),
    );
    const { user } = renderShop('/shop-app/account');
    expect(await screen.findByText(/Qarz/)).toHaveTextContent(/150\s000/);
    await user.click(screen.getByRole('link', { name: 'Akt sverka' }));
    expect(await screen.findByText("Bu davrda harakat yo'q")).toBeInTheDocument();
  });
});
