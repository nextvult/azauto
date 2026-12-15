/**
 * Birlashtirish (F1–F3): feature sahifalari haqiqiy ilova jadvalida (`router.tsx`), Shell, menyu
 * va guard'lar bilan ishlaydi.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, http, HttpResponse, makeAdmin, makeUser, server } from '@/test';
import { renderApp } from '@/test/renderWithProviders';

const menu = () => screen.findByRole('navigation', { name: 'Asosiy menyu' });

describe('Sozlamalar (F.8.1) ilova ichida', () => {
  it("admin: menyudan /settings → bo'limlar ro'yxati → «Xodimlar» layout ichida ochiladi", async () => {
    server.use(http.get(`${API}/users`, () => HttpResponse.json({ items: [], nextCursor: null })));
    const { user, router } = renderApp({ route: '/deals', user: makeAdmin() });

    await user.click(within(await menu()).getByRole('link', { name: 'Sozlamalar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Boshqaruv sozlamalari' }),
    ).toBeInTheDocument();
    const main = within(screen.getByRole('main'));
    const sales = main.getByRole('region', { name: 'Savdo' });
    expect(
      within(sales)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual(['/settings/pipeline', '/settings/distribution']);
    expect(within(sales).getByRole('link', { name: 'Voronka bosqichlari' })).toBeInTheDocument();

    const team = main.getByRole('region', { name: 'Mijozlar va jamoa' });
    await user.click(within(team).getByRole('link', { name: 'Xodimlar va loginlar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/users'));

    // Layout joyida: orqaga va ichki navigatsiya; bo'lim nomi sahifaning o'zida (takrorlanmaydi).
    expect(await screen.findByRole('link', { name: 'Orqaga' })).toHaveAttribute(
      'href',
      '/settings',
    );
    expect(screen.getByRole('navigation', { name: "Sozlamalar bo'limlari" })).toBeInTheDocument();
    const content = document.querySelector('.settings-layout__content')!;
    expect(
      await within(content as HTMLElement).findByRole('heading', { name: 'Xodimlar va loginlar' }),
    ).toBeInTheDocument();
    const header = document.querySelector('.settings-layout__header')!;
    expect(within(header as HTMLElement).queryByRole('heading')).not.toBeInTheDocument();
  });

  it("ruxsatsiz xodim menyuda «Sozlamalar» ni ko'rmaydi, havola orqali — «Ruxsat yo'q»", async () => {
    renderApp({ route: '/settings/users', user: makeUser({ permissions: [] }) });
    expect(await screen.findByRole('heading', { name: "Ruxsat yo'q" })).toBeInTheDocument();
    const nav = await menu();
    expect(within(nav).queryByRole('link', { name: 'Sozlamalar' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Savdo' })).toBeInTheDocument();
  });

  it("menyuda «Yangi kelganlar» — Savdo'dan keyin", async () => {
    renderApp({ route: '/settings', user: makeAdmin() });
    const links = within(await menu())
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(links.indexOf('/deals/unsorted')).toBe(links.indexOf('/deals') + 1);
    expect(links).toContain('/settings');
  });
});

describe('Kirish va akkaunt', () => {
  it('/login haqiqiy formani ko`rsatadi', async () => {
    renderApp({ route: '/login', user: null });
    expect(await screen.findByRole('heading', { level: 1, name: 'Kirish' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Login')).toBeInTheDocument();
    expect(screen.getByLabelText('Parol')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kirish' })).toBeInTheDocument();
  });

  it('«Mening akkauntim» xodim menyusidan ochiladi va yopiladi', async () => {
    const { user } = renderApp({
      route: '/deals',
      user: makeAdmin({ name: 'Bosh', login: 'bosh' }),
    });
    await user.click(await screen.findByRole('button', { name: 'Bosh' }));
    await user.click(screen.getByRole('button', { name: 'Mening akkauntim' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mening akkauntim' });
    expect(within(dialog).getByText('bosh')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Yopish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
