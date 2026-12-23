import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiErrorOf, http, HttpResponse, makeAdmin, makeUser, server } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { ordersRoutes } from '../routes';
import { makeOrder, orderListHandlers } from '../testing/handlers';
import type { Order } from '../types';

const API = '/api/v1';
const routeTree = ordersRoutes.map((r) => ({ ...r, path: `/${r.path}` }));

function rows() {
  return within(screen.getByRole('table')).getAllByRole('row').slice(1);
}

describe('OrdersPage (GET /orders)', () => {
  const open = makeOrder({ label: 'Z1201', number: 1201 });
  const done = makeOrder({
    id: '0b7c4a8e-9999-4c2a-9d1e-0000000000aa',
    label: 'Z1199',
    number: 1199,
    status: 'DELIVERED',
    can: { deliver: false, cancel: false, createInvoice: true, moveStage: false },
  });

  it('ro‘yxat, sanoqlar, yorliq bo‘yicha so‘rov (tab) va «Namuna» belgisi yo‘q', async () => {
    const log: URL[] = [];
    server.use(...orderListHandlers([open, done], log));
    const { user } = renderRoutes(routeTree, { route: '/orders' });
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(screen.queryByText("Namuna ma'lumot")).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Hammasi\s*2/ })).toBeVisible();
    // Chegirma (dona): jami − to'lov.
    expect(screen.getAllByText('chegirma — 50 000')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: /^Berildi\s*1/ }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(log.at(-1)?.searchParams.get('tab')).toBe('DELIVERED');
    expect(log.at(-1)?.searchParams.get('limit')).toBe('30');
  });

  it('operator (orders.deliver yo‘q): «Bekor qilingan» yorlig‘i yo‘q; server `can` bo‘yicha tugmalar yashirin', async () => {
    const order = makeOrder({
      can: { deliver: false, cancel: false, createInvoice: true, moveStage: false },
    });
    server.use(...orderListHandlers([order]));
    const { user } = renderRoutes(routeTree, { route: '/orders', user: makeUser() });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.queryByRole('button', { name: /Bekor qilingan/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buyurtma Z1201 tafsiloti' }));
    const drawer = await screen.findByRole('dialog', { name: /Buyurtma Z1201/ });
    expect(await within(drawer).findByText('Kalodka old')).toBeVisible();
    expect(within(drawer).queryByRole('button', { name: 'Mijozga berildi' })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: 'Bekor qilish' })).toBeNull();
  });

  it('«Mijozga berildi»: POST /deliver { version }, muvaffaqiyat xabari', async () => {
    const orders: Order[] = [makeOrder()];
    let sent: unknown;
    server.use(
      ...orderListHandlers(orders),
      http.post(`${API}/orders/:id/deliver`, async ({ request }) => {
        sent = await request.json();
        orders[0] = { ...orders[0]!, status: 'DELIVERED', version: 4 };
        return HttpResponse.json(orders[0]);
      }),
    );
    const { user } = renderRoutes(routeTree, { route: '/orders', user: makeAdmin() });
    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Buyurtma Z1201 tafsiloti' }));
    const drawer = await screen.findByRole('dialog', { name: /Buyurtma Z1201/ });
    await user.click(await within(drawer).findByRole('button', { name: 'Mijozga berildi' }));
    expect(await screen.findByText('Buyurtma berildi deb belgilandi')).toBeVisible();
    expect(sent).toEqual({ version: 3 });
    await waitFor(() => expect(within(rows()[0]!).getByText('Berildi')).toBeVisible());
  });

  it('«Mijozga berildi» xatosi: 409 ORDER_STOCK_CHANGED — matn, oyna ochiq qoladi', async () => {
    server.use(
      ...orderListHandlers([makeOrder()]),
      http.post(`${API}/orders/:id/deliver`, () => apiErrorOf('ORDER_STOCK_CHANGED')),
    );
    const { user } = renderRoutes(routeTree, { route: '/orders', user: makeAdmin() });
    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Buyurtma Z1201 tafsiloti' }));
    const drawer = await screen.findByRole('dialog', { name: /Buyurtma Z1201/ });
    await user.click(await within(drawer).findByRole('button', { name: 'Mijozga berildi' }));
    expect(await screen.findByText("Qoldiq o'zgardi — tekshiruv rad etildi")).toBeVisible();
    expect(screen.getByRole('dialog', { name: /Buyurtma Z1201/ })).toBeVisible();
  });

  it('bekor qilish: sabab majburiy, POST /cancel { reason, version }', async () => {
    let sent: unknown;
    const order = makeOrder();
    server.use(
      ...orderListHandlers([order]),
      http.post(`${API}/orders/:id/cancel`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ ...order, status: 'CANCELLED', cancelReason: 'Xato' });
      }),
    );
    const { user } = renderRoutes(routeTree, { route: '/orders', user: makeAdmin() });
    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Buyurtma Z1201 tafsiloti' }));
    const drawer = await screen.findByRole('dialog', { name: /Buyurtma Z1201/ });
    await user.click(await within(drawer).findByRole('button', { name: 'Bekor qilish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Buyurtma Z1201ni bekor qilish' });
    await user.click(within(dialog).getByRole('button', { name: 'Buyurtmani bekor qilish' }));
    expect(await within(dialog).findByText('Sababni yozing')).toBeVisible();
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Sabab/ }), {
      target: { value: 'Xato' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Buyurtmani bekor qilish' }));
    expect(await screen.findByText('Buyurtma Z1201 bekor qilindi')).toBeVisible();
    expect(sent).toEqual({ reason: 'Xato', version: 3 });
  });

  it('online to‘lov havolasi: POST /invoices; provayder ulanmagan — xato matni', async () => {
    server.use(
      ...orderListHandlers([makeOrder()]),
      http.post(`${API}/orders/:id/invoices`, () => apiErrorOf('PAYMENT_PROVIDER_NOT_CONFIGURED')),
    );
    const { user } = renderRoutes(routeTree, { route: '/orders', user: makeAdmin() });
    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Buyurtma Z1201 tafsiloti' }));
    const drawer = await screen.findByRole('dialog', { name: /Buyurtma Z1201/ });
    await user.click(
      await within(drawer).findByRole('button', { name: "To'lov havolasi · 350 000 so'm" }),
    );
    const dialog = await screen.findByRole('dialog', { name: "To'lov havolasi · Z1201" });
    expect(within(dialog).getByRole('textbox', { name: /Summa/ })).toHaveValue('350000');
    await user.click(within(dialog).getByRole('button', { name: 'Havola yaratish' }));
    expect(
      await within(dialog).findByText("Payme/Click ulanmagan — Sozlamalar → Online to'lov"),
    ).toBeVisible();
  });

  it('online to‘lov havolasi: muvaffaqiyat — havolalar ko‘rinadi', async () => {
    let sent: unknown;
    server.use(
      ...orderListHandlers([makeOrder()]),
      http.post(`${API}/orders/:id/invoices`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(
          {
            groupId: 'g1',
            invoices: [
              {
                id: 'i1',
                provider: 'TEST',
                amountUzs: '350000.00',
                status: 'NEW',
                paymentUrl: 'https://pay.test/i1',
              },
            ],
          },
          { status: 201 },
        );
      }),
    );
    const { user } = renderRoutes(routeTree, { route: '/orders', user: makeAdmin() });
    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Buyurtma Z1201 tafsiloti' }));
    const drawer = await screen.findByRole('dialog', { name: /Buyurtma Z1201/ });
    await user.click(await within(drawer).findByRole('button', { name: /To'lov havolasi/ }));
    const dialog = await screen.findByRole('dialog', { name: "To'lov havolasi · Z1201" });
    await user.click(within(dialog).getByRole('button', { name: 'Havola yaratish' }));
    expect(await within(dialog).findByText('https://pay.test/i1')).toBeVisible();
    expect(sent).toEqual({ amountUzs: '350000' });
  });

  it('ro‘yxat xatosi: xato holati va qayta urinish', async () => {
    server.use(http.get(`${API}/orders`, () => apiErrorOf('FORBIDDEN')));
    server.use(
      http.get(`${API}/orders/counts`, () =>
        HttpResponse.json({ all: 0, inProgress: 0, delivered: 0 }),
      ),
    );
    renderRoutes(routeTree, { route: '/orders' });
    expect(await screen.findByRole('button', { name: /Qayta/ })).toBeVisible();
  });
});

describe('Optom (segment WHOLESALE)', () => {
  const wholesaleUser = () => makeUser({ role: 'WHOLESALE_MANAGER' });

  it('bosqich: «Tayyor» oynasi — «Faqat holatni o‘zgartirish» POST wholesale-stage', async () => {
    const order = makeOrder({
      segment: 'WHOLESALE',
      wholesaleStage: 'PICKING',
      totals: { ...makeOrder().totals, discountUzs: undefined, debtUzs: '350000.00' },
      can: { deliver: false, cancel: false, createInvoice: true, moveStage: true },
    });
    let sent: unknown;
    server.use(
      ...orderListHandlers([order]),
      http.get(`${API}/orders/:id/ready-message`, () =>
        HttpResponse.json({ text: 'Z1201 tayyor', canSend: true }),
      ),
      http.post(`${API}/orders/:id/wholesale-stage`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({ order: { ...order, wholesaleStage: 'READY', version: 4 } });
      }),
    );
    const { user } = renderRoutes(routeTree, { route: '/orders', user: wholesaleUser() });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.getByText('nasiya — 350 000')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Buyurtma Z1201 tafsiloti' }));
    const drawer = await screen.findByRole('dialog', { name: /Buyurtma Z1201/ });
    await user.click(await within(drawer).findByRole('button', { name: /^Tayyor/ }));
    const ready = await screen.findByRole('dialog', { name: 'Yuk tayyor — mijozga xabar' });
    expect(await within(ready).findByDisplayValue('Z1201 tayyor')).toBeVisible();
    await user.click(within(ready).getByRole('button', { name: "Faqat holatni o'zgartirish" }));
    await waitFor(() => expect(sent).toEqual({ direction: 'FORWARD', version: 3, notify: false }));
  });

  it('«To‘landi»: 409 ORDER_UNPAID_CONFIRM_REQUIRED → tasdiq → confirmUnpaid: true', async () => {
    const order = makeOrder({
      segment: 'WHOLESALE',
      wholesaleStage: 'SHIPPED',
      totals: { ...makeOrder().totals, discountUzs: undefined, debtUzs: '350000.00' },
      can: { deliver: false, cancel: false, createInvoice: true, moveStage: true },
    });
    const bodies: unknown[] = [];
    server.use(
      ...orderListHandlers([order]),
      http.post(`${API}/orders/:id/wholesale-stage`, async ({ request }) => {
        const b = (await request.json()) as { confirmUnpaid?: boolean };
        bodies.push(b);
        if (!b.confirmUnpaid)
          return apiErrorOf('ORDER_UNPAID_CONFIRM_REQUIRED', { debtUzs: '350000.00' });
        return HttpResponse.json({
          order: { ...order, wholesaleStage: 'PAID', status: 'DELIVERED' },
        });
      }),
    );
    const { user } = renderRoutes(routeTree, { route: '/orders', user: wholesaleUser() });
    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Buyurtma Z1201 tafsiloti' }));
    const drawer = await screen.findByRole('dialog', { name: /Buyurtma Z1201/ });
    await user.click(await within(drawer).findByRole('button', { name: /^To'landi/ }));
    const confirm = await screen.findByRole('dialog', { name: "To'landi deb belgilash" });
    expect(
      within(confirm).getByText("To'landi deb belgilaysizmi? Qoldiq: 350 000 so'm"),
    ).toBeVisible();
    await user.click(within(confirm).getByRole('button', { name: "Ha, to'landi" }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual({ direction: 'FORWARD', version: 3, confirmUnpaid: true });
  });

  it('optom doskasi: kartochkadagi version bilan bosqich o‘tadi, qo‘shimcha GET /orders/:id yo‘q', async () => {
    const bodies: unknown[] = [];
    let fetched = 0;
    server.use(
      ...orderListHandlers([]),
      http.get(`${API}/orders/:id`, () => {
        fetched += 1;
        return HttpResponse.json({});
      }),
      http.post(`${API}/orders/:id/wholesale-stage`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({
          order: { ...makeOrder({ segment: 'WHOLESALE' }), wholesaleStage: 'PICKING' },
        });
      }),
      http.get(`${API}/orders/wholesale/board`, () =>
        HttpResponse.json({
          columns: [
            {
              stage: 'LIST_RECEIVED',
              count: 1,
              sumUzs: '700000.00',
              nextCursor: null,
              items: [
                {
                  id: 'w1',
                  number: 7,
                  label: 'Z7',
                  createdAt: '2026-12-18T09:00:00.000Z',
                  shopName: 'Avto Do‘kon',
                  clientName: 'Ali',
                  itemsQuantity: '2',
                  totalUzs: '700000.00',
                  debtUzs: '700000.00',
                  wholesaleStageChangedAt: '2026-12-18T09:00:00.000Z',
                  version: 3,
                },
              ],
            },
            { stage: 'PICKING', count: 0, sumUzs: '0.00', items: [], nextCursor: null },
            { stage: 'READY', count: 0, sumUzs: '0.00', items: [], nextCursor: null },
            { stage: 'SHIPPED', count: 0, sumUzs: '0.00', items: [], nextCursor: null },
            { stage: 'PAID', count: 5, sumUzs: '0.00', items: [], nextCursor: null },
          ],
        }),
      ),
    );
    const ctx = renderRoutes(routeTree, { route: '/orders?view=board', user: wholesaleUser() });
    const col = await screen.findByRole('region', { name: "Ro'yxat keldi" });
    await ctx.user.click(within(col).getByRole('button', { name: /Yig'ilmoqda/ }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({ direction: 'FORWARD', version: 3 });
    expect(fetched).toBe(0);
  });

  it('optom doskasi: ustunlar, soni va summa (GET /orders/wholesale/board)', async () => {
    server.use(
      ...orderListHandlers([]),
      http.get(`${API}/orders/wholesale/board`, () =>
        HttpResponse.json({
          columns: [
            {
              stage: 'LIST_RECEIVED',
              count: 1,
              sumUzs: '700000.00',
              nextCursor: null,
              items: [
                {
                  id: 'w1',
                  number: 7,
                  label: 'Z7',
                  createdAt: '2026-12-18T09:00:00.000Z',
                  shopName: 'Avto Do‘kon',
                  clientName: 'Ali',
                  itemsQuantity: '2',
                  totalUzs: '700000.00',
                  debtUzs: '700000.00',
                  wholesaleStageChangedAt: '2026-12-18T09:00:00.000Z',
                  version: 3,
                },
              ],
            },
            { stage: 'PICKING', count: 0, sumUzs: '0.00', items: [], nextCursor: null },
            { stage: 'READY', count: 0, sumUzs: '0.00', items: [], nextCursor: null },
            { stage: 'SHIPPED', count: 0, sumUzs: '0.00', items: [], nextCursor: null },
            { stage: 'PAID', count: 5, sumUzs: '0.00', items: [], nextCursor: null },
          ],
        }),
      ),
    );
    renderRoutes(routeTree, { route: '/orders?view=board', user: wholesaleUser() });
    const col = await screen.findByRole('region', { name: "Ro'yxat keldi" });
    expect(within(col).getByText('Avto Do‘kon')).toBeVisible();
    expect(within(col).getByText('qoldi 700 000')).toBeVisible();
    expect(screen.getByRole('button', { name: "To'langanlar (5)" })).toBeVisible();
    expect(screen.queryByRole('region', { name: "To'landi" })).toBeNull();
  });
});
