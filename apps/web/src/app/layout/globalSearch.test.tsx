/**
 * D-02: global qidiruv — sahifalar (ruxsat bo'yicha), mijozlar (`GET /clients?q=`), klaviatura va a11y.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, http, HttpResponse, makeAdmin, makeUser, server } from '@/test';
import { renderApp } from '@/test/renderWithProviders';

function mockClients(items: Array<{ id: string; name: string; primaryPhone: string | null }>) {
  const seen: string[] = [];
  server.use(
    http.get(`${API}/clients`, ({ request }) => {
      seen.push(new URL(request.url).searchParams.get('q') ?? '');
      return HttpResponse.json({ items, nextCursor: null });
    }),
  );
  return seen;
}

describe('Global qidiruv (D-02)', () => {
  it('sahifalar va mijozlar chiqadi, ↓ + Enter tanlangan mijoz kartasini ochadi', async () => {
    const seen = mockClients([
      {
        id: '0190a000-0000-7000-8000-000000000001',
        name: 'Ali Valiyev',
        primaryPhone: '+998 90 123 45 67',
      },
    ]);
    const { user, router } = renderApp({ route: '/deals', user: makeAdmin() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, 'mijoz');
    const list = await screen.findByRole('listbox', { name: 'Qidiruv' });
    expect(box).toHaveAttribute('aria-expanded', 'true');
    // Sahifa (menyu punkti «Mijozlar») — lokal filtr
    expect(within(list).getByRole('group', { name: 'Sahifalar' })).toBeInTheDocument();
    // Mijoz — API (debounce'dan keyin bitta so'rov)
    expect(await within(list).findByRole('option', { name: /Ali Valiyev/ })).toBeInTheDocument();
    expect(seen).toEqual(['mijoz']);
    const options = within(list).getAllByRole('option');
    const ali = options.findIndex((o) => /Ali Valiyev/.test(o.textContent ?? ''));
    for (let i = 0; i < ali; i++) await user.keyboard('{ArrowDown}');
    expect(box).toHaveAttribute('aria-activedescendant', options[ali]!.id);
    expect(options[ali]).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/clients/0190a000-0000-7000-8000-000000000001'),
    );
    expect(box).toHaveValue('');
  });

  it('darhol Enter — birinchi natija (sahifa) standart ajratilgan va ochiladi', async () => {
    mockClients([]);
    const { user, router } = renderApp({ route: '/deals', user: makeAdmin() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, 'mijoz');
    const list = await screen.findByRole('listbox', { name: 'Qidiruv' });
    const first = within(list).getAllByRole('option')[0]!;
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(box).toHaveAttribute('aria-activedescendant', first.id);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/clients'));
    expect(router.state.location.search).toBe('');
  });

  it("bo'shliqli telefon bo'lagi raqamga keltirilib qidiriladi", async () => {
    const seen = mockClients([]);
    const { user } = renderApp({ route: '/deals', user: makeAdmin() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, '+998 90 565');
    await waitFor(() => expect(seen).toEqual(['99890565']));
  });

  it('Enter tanlovsiz — /clients?q=… ga o`tadi', async () => {
    mockClients([]);
    const { user, router } = renderApp({ route: '/deals', user: makeAdmin() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, 'zzqq{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/clients'));
    expect(router.state.location.search).toBe('?q=zzqq');
  });

  it("natija yo'q — bo'sh holat matni; Esc tozalaydi va panel yopiladi", async () => {
    const { user } = renderApp({ route: '/deals', user: makeUser() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    // Bitta belgi: mijozlar so'rovi yo'q (2 belgidan), hech bir sahifa nomida «ё» yo'q.
    await user.type(box, 'ё');
    expect(await screen.findByText(/«ё» bo'yicha hech narsa topilmadi/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(box).toHaveValue('');
    expect(box).toHaveAttribute('aria-expanded', 'false');
  });

  it("ruxsati yo'q sahifa qidiruvda chiqmaydi (operator: «Xodimlar va loginlar» yo'q)", async () => {
    mockClients([]);
    const { user } = renderApp({ route: '/deals', user: makeUser() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, 'login');
    await screen.findByText(/hech narsa topilmadi|Barcha mijozlar/);
    expect(screen.queryByRole('option', { name: /Xodimlar va loginlar/ })).not.toBeInTheDocument();
  });

  it('admin: ichki sozlama sahifasi topiladi va ochiladi', async () => {
    mockClients([]);
    const { user, router } = renderApp({ route: '/deals', user: makeAdmin() });
    const box = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.click(box);
    await user.type(box, 'loginlar');
    const opt = await screen.findByRole('option', { name: /Xodimlar va loginlar/ });
    await user.click(opt);
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/users'));
  });
});
