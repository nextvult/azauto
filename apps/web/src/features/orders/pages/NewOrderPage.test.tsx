import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAuthStore } from '@/auth/authStore';
import { apiErrorOf, http, HttpResponse, makeUser, server } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { clearSavedDraft, initialDraft, loadSavedDraft, saveDraft } from '../draft';
import { ordersRoutes } from '../routes';
import {
  makeOrder,
  newOrderHandlers,
  orderListHandlers,
  PRODUCT,
  TEST_CLIENT,
} from '../testing/handlers';
import type { OrderCreateBody } from '../types';

const API = '/api/v1';
const routeTree = ordersRoutes.map((r) => ({ ...r, path: `/${r.path}` }));

async function fillOrder(user: ReturnType<typeof renderRoutes>['user']) {
  const dialog = await screen.findByRole('dialog', { name: 'Yangi buyurtma' });
  await user.type(
    await within(dialog).findByRole('searchbox', { name: 'Mijozni qidirish' }),
    'Sinov',
  );
  const results = await within(dialog).findByRole('list', { name: 'Topilgan mijozlar' });
  // Donada telefonsiz mijozni tanlab bo'lmaydi (4.8.1).
  expect(within(results).getByRole('button', { name: /Sinov Telefonsiz/ })).toBeDisabled();
  await user.click(within(results).getByRole('button', { name: /Sinov Mijoz/ }));
  await user.click(
    await within(dialog).findByRole('button', {
      name: `${PRODUCT.name} ${PRODUCT.code} — qo'shish`,
    }),
  );
  return dialog;
}

describe('NewOrderPage (bitta oyna, POST /orders)', () => {
  beforeEach(() => clearSavedDraft());

  it('mijoz → tovar → avtomatik naqd → saqlash: Idempotency-Key, tana, buyurtma oynasi ochiladi', async () => {
    const previews: OrderCreateBody[] = [];
    let created: { body: OrderCreateBody; key: string | null } | null = null;
    const order = makeOrder({ label: 'Z1300', number: 1300 });
    server.use(
      ...newOrderHandlers({ previews }),
      ...orderListHandlers([order]),
      http.post(`${API}/orders`, async ({ request }) => {
        created = {
          body: (await request.json()) as OrderCreateBody,
          key: request.headers.get('Idempotency-Key'),
        };
        return HttpResponse.json(order, { status: 201 });
      }),
    );
    const { user, router } = renderRoutes(routeTree, { route: '/orders/new' });
    const dialog = await fillOrder(user);
    // Naqd avtomatik to'liq summaga (manba 2.2, 7-qadam).
    expect(within(dialog).getByRole('textbox', { name: 'Naqd' })).toHaveValue('350000');
    expect(await within(dialog).findByText("To'liq to'landi")).toBeVisible();
    // Jonli xulosa serverdan (4.8.2).
    await waitFor(() => expect(previews.length).toBeGreaterThan(0));
    expect(previews.at(-1)?.payments).toEqual([{ method: 'CASH', amount: '350000' }]);

    await user.click(within(dialog).getByRole('button', { name: 'Buyurtmani saqlash' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/orders'));
    expect(created!.key).toMatch(/^[0-9a-f-]{36}$/);
    expect(created!.body).toEqual({
      clientId: TEST_CLIENT.id,
      vehicleId: 'v1',
      items: [{ productId: PRODUCT.id, quantity: '1' }],
      payments: [{ method: 'CASH', amount: '350000' }],
    });
    expect(await screen.findByText('Buyurtma yaratildi: Z1300 · Jarayonda')).toBeVisible();
    expect(await screen.findByRole('dialog', { name: /Buyurtma Z1300/ })).toBeVisible();
    expect(loadSavedDraft(useAuthStore.getState().user!.id, 'RETAIL')).toBeNull();
  });

  it('boshqa usul yozilsa naqd qolgan summaga moslanadi; to‘lov ko‘p — saqlanmaydi', async () => {
    server.use(...newOrderHandlers(), ...orderListHandlers([]));
    const { user } = renderRoutes(routeTree, { route: '/orders/new' });
    const dialog = await fillOrder(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Plastik' }), '100000');
    expect(within(dialog).getByRole('textbox', { name: 'Naqd' })).toHaveValue('250000');
    await user.type(within(dialog).getByRole('textbox', { name: "O'tkazma" }), '400000');
    expect(await within(dialog).findByText(/To'lov jamidan ko'p/)).toBeVisible();
  });

  it('server xatosi (409 ORDER_STOCK_INSUFFICIENT) — matn, oyna ochiq', async () => {
    server.use(
      ...newOrderHandlers(),
      ...orderListHandlers([]),
      http.post(`${API}/orders`, () => apiErrorOf('ORDER_STOCK_INSUFFICIENT')),
    );
    const { user, router } = renderRoutes(routeTree, { route: '/orders/new' });
    const dialog = await fillOrder(user);
    await user.click(within(dialog).getByRole('button', { name: 'Buyurtmani saqlash' }));
    expect(await screen.findByText("Qoldiq yetmaydi — soni mavjud qoldiqdan ko'p")).toBeVisible();
    expect(router.state.location.pathname).toBe('/orders/new');
  });

  it('aloqa yo‘q — «Yuborilmadi», qayta yuborishda o‘sha Idempotency-Key', async () => {
    const keys: (string | null)[] = [];
    let fail = true;
    server.use(
      ...newOrderHandlers(),
      ...orderListHandlers([makeOrder()]),
      http.post(`${API}/orders`, ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'));
        if (fail) return HttpResponse.error();
        return HttpResponse.json(makeOrder(), { status: 201 });
      }),
    );
    const { user, router } = renderRoutes(routeTree, { route: '/orders/new' });
    const dialog = await fillOrder(user);
    await user.click(within(dialog).getByRole('button', { name: 'Buyurtmani saqlash' }));
    expect(await within(dialog).findByText(/Yuborilmadi/)).toBeVisible();
    fail = false;
    await user.click(within(dialog).getByRole('button', { name: 'Buyurtmani saqlash' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/orders'));
    expect(keys.length).toBeGreaterThanOrEqual(2);
    expect(new Set(keys).size).toBe(1);
  });

  it('mijozsiz saqlanmaydi; qoralama F5 da tiklanadi', async () => {
    server.use(...newOrderHandlers(), ...orderListHandlers([]));
    const me = makeUser();
    saveDraft(me.id, {
      ...initialDraft('RETAIL'),
      note: 'Ertaga keladi',
    });
    const { user } = renderRoutes(routeTree, { route: '/orders/new', user: me });
    const dialog = await screen.findByRole('dialog', { name: 'Yangi buyurtma' });
    expect(await within(dialog).findByRole('textbox', { name: 'Izoh' })).toHaveValue(
      'Ertaga keladi',
    );
    // Tovarsiz saqlash tugmasi o'chiq (manba 2.2, 8-qadam).
    expect(within(dialog).getByRole('button', { name: 'Buyurtmani saqlash' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    expect(loadSavedDraft(me.id, 'RETAIL')).toBeNull();
  });

  it('optom: telefonsiz mijoz tanlanadi, sarlavha «Yangi optom ro‘yxat»', async () => {
    server.use(...newOrderHandlers(), ...orderListHandlers([]));
    const { user } = renderRoutes(routeTree, {
      route: '/orders/new',
      user: makeUser({ role: 'WHOLESALE_MANAGER' }),
    });
    const dialog = await screen.findByRole('dialog', { name: "Yangi optom ro'yxat" });
    await user.type(
      await within(dialog).findByRole('searchbox', { name: 'Mijozni qidirish' }),
      'Sinov',
    );
    const results = await within(dialog).findByRole('list', { name: 'Topilgan mijozlar' });
    expect(within(results).getByRole('button', { name: /Sinov Telefonsiz/ })).toBeEnabled();
  });
});
