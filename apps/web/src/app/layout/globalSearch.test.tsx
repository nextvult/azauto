/**
 * F.12.4 / tz/09 7.6: global qidiruv — yagona `GET /search?q=` (mijozlar va buyurtmalar),
 * klaviatura (↑/↓, Enter, Esc) va a11y (combobox + listbox).
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, http, HttpResponse, makeAdmin, makeUser, server } from '@/test';
import { renderApp } from '@/test/renderWithProviders';

const CLIENT_ID = '0190a000-0000-7000-8000-000000000001';
const ORDER_ID = '0190a000-0000-7000-8000-0000000000a1';

type Hits = { clients?: unknown[]; orders?: unknown[] };

function mockSearch(hits: Hits = {}) {
  const seen: string[] = [];
  server.use(
    http.get(`${API}/search`, ({ request }) => {
      seen.push(new URL(request.url).searchParams.get('q') ?? '');
      return HttpResponse.json({
        tooShort: false,
        clients: hits.clients ?? [],
        orders: hits.orders ?? [],
      });
    }),
  );
  return seen;
}

const ali = {
  id: CLIENT_ID,
  number: 1204,
  name: 'Ali Valiyev',
  avatarUrl: null,
  primaryPhone: '+998901234567',
  ownerName: 'Zafar',
  matchedBy: 'TEXT',
};
const order = {
  id: ORDER_ID,
  number: 1234,
  clientId: CLIENT_ID,
  clientName: 'Ali Valiyev',
  totalUzs: '850000.00',
  status: 'DELIVERED',
  createdAt: '2026-12-20T10:00:00.000Z',
};

describe('Global qidiruv (F.12.4, GET /search)', () => {
  it('mijozlar va buyurtmalar guruhlarda; so`z o`zgartirilmay yuboriladi; Enter — birinchi natija', async () => {
    const seen = mockSearch({ clients: [ali], orders: [order] });
    const { user, router } = renderApp({ route: '/deals', user: makeAdmin() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, 'ali');
    const list = await screen.findByRole('listbox', { name: 'Qidiruv' });
    expect(await within(list).findByRole('option', { name: /\+998901234567/ })).toBeInTheDocument();
    expect(within(list).getByRole('group', { name: 'Mijozlar' })).toBeInTheDocument();
    expect(within(list).getByRole('group', { name: 'Buyurtmalar' })).toBeInTheDocument();
    expect(seen).toEqual(['ali']);
    const first = within(list).getAllByRole('option')[0]!;
    expect(first).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe(`/clients/${CLIENT_ID}`));
    expect(box).toHaveValue('');
  });

  it('buyurtma: ↓ bilan tanlanib, Buyurtmalar sahifasida o`sha karta ochiladi (state.open)', async () => {
    mockSearch({ clients: [ali], orders: [order] });
    const { user, router } = renderApp({ route: '/deals', user: makeAdmin() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, '1234');
    const list = await screen.findByRole('listbox', { name: 'Qidiruv' });
    const opt = await within(list).findByRole('option', { name: /850/ });
    await user.keyboard('{ArrowDown}');
    expect(opt).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/orders'));
    expect(router.state.location.state).toEqual({ open: ORDER_ID });
  });

  it('telefon bo`lagi o`zgartirilmay yuboriladi (normallashtirish — backend, 1.13.2)', async () => {
    const seen = mockSearch();
    const { user } = renderApp({ route: '/deals', user: makeAdmin() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, '+998 90 565');
    await waitFor(() => expect(seen).toEqual(['+998 90 565']));
  });

  it("natija yo'q — bo'sh holat matni; Enter hech qayerga o'tmaydi; Esc tozalaydi", async () => {
    mockSearch();
    const { user, router } = renderApp({ route: '/deals', user: makeUser() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, 'zzqq');
    expect(await screen.findByText(/«zzqq» bo'yicha hech narsa topilmadi/)).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(router.state.location.pathname).toBe('/deals');
    await user.keyboard('{Escape}');
    expect(box).toHaveValue('');
    expect(box).toHaveAttribute('aria-expanded', 'false');
  });

  it('bitta belgi — so`rov yuborilmaydi (kamida 2 belgi)', async () => {
    const seen = mockSearch();
    const { user } = renderApp({ route: '/deals', user: makeUser() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, 'a');
    await screen.findByText(/«a» bo'yicha hech narsa topilmadi/);
    await new Promise((r) => setTimeout(r, 400));
    expect(seen).toEqual([]);
  });
});
