import type { ShopAdminOrder } from '@azauto/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiErrorOf, http, HttpResponse, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeShopOrder } from '../testing/factories';
import ShopOrdersPage from './ShopOrdersPage';

function setup(items: ShopAdminOrder[]) {
  const lists: URL[] = [];
  const patches: unknown[] = [];
  server.use(
    http.get(`${API}/shop/admin/orders`, ({ request }) => {
      const url = new URL(request.url);
      lists.push(url);
      const status = url.searchParams.get('status');
      return HttpResponse.json({
        items: status ? items.filter((i) => i.status === status) : items,
        nextCursor: null,
      });
    }),
    http.get(`${API}/shop/admin/orders/:id`, ({ params }) =>
      HttpResponse.json(items.find((i) => i.id === params.id)),
    ),
    http.patch(`${API}/shop/admin/orders/:id/status`, async ({ request, params }) => {
      const body = (await request.json()) as { status: string; version: number };
      patches.push({ id: params.id, ...body });
      const o = items.find((i) => i.id === params.id)!;
      return HttpResponse.json({ ...o, status: body.status, version: o.version + 1 });
    }),
  );
  const view = renderWithProviders(<ShopOrdersPage />, {
    user: makeUser({ permissions: ['shop.orders'] }),
  });
  return { ...view, lists, patches };
}

describe('ShopOrdersPage (8.3.7)', () => {
  it('qatorlar: raqam, mijoz, summa, holat, sinov belgisi va 4-modul havolasi', async () => {
    setup([
      makeShopOrder({ number: 'S101', isTest: true }),
      makeShopOrder({ number: 'S102', status: 'CONFIRMED' }),
    ]);
    expect(await screen.findByText('S101')).toBeInTheDocument();
    expect(screen.getByText('Sinov')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Ochish' })).toHaveLength(2);
    expect(screen.getAllByText('Tasdiqlandi').length).toBeGreaterThan(0);
  });

  it('holat filtri `status` parametri bilan', async () => {
    const { user, lists } = setup([makeShopOrder()]);
    await screen.findByText(/^S\d+/);
    await user.click(screen.getByRole('tab', { name: 'Tayyor' }));
    await waitFor(() => expect(lists.at(-1)?.searchParams.get('status')).toBe('READY'));
  });

  it("holat o'tishi 8.3.5 jadvali bo'yicha, `version` bilan", async () => {
    const o = makeShopOrder({ number: 'S200', version: 4 });
    const { user, patches } = setup([o]);
    await user.click(await screen.findByText('S200'));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('button', { name: 'Tasdiqlash' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Yakunlash' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Tasdiqlash' }));
    await waitFor(() => expect(patches).toEqual([{ id: o.id, status: 'CONFIRMED', version: 4 }]));
  });

  it('409 SHOP_ORDER_INVALID_TRANSITION — xato matni', async () => {
    const o = makeShopOrder({ number: 'S300' });
    const { user } = setup([o]);
    server.use(
      http.patch(`${API}/shop/admin/orders/:id/status`, () =>
        apiErrorOf('SHOP_ORDER_INVALID_TRANSITION'),
      ),
    );
    await user.click(await screen.findByText('S300'));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('button', { name: 'Tasdiqlash' }));
    expect(await screen.findByText("Bu holatga o'tib bo'lmaydi")).toBeInTheDocument();
  });

  it("do'kon o'chiq — SHOP_DISABLED matni", async () => {
    server.use(http.get(`${API}/shop/admin/orders`, () => apiErrorOf('SHOP_DISABLED')));
    renderWithProviders(<ShopOrdersPage />, { user: makeUser({ permissions: ['shop.orders'] }) });
    expect(await screen.findByText("Do'kon o'chiq")).toBeInTheDocument();
  });
});
