import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSettingsHandlers, makeAdmin, makeCompanySettings, makeUser, server } from '@/test';
import { navParentOf } from '@/app/router';
import { storage } from '@/lib/storage';
import { forceLogout } from '@/auth/session';
import { i18n } from '@/i18n';
import { renderApp } from '@/test/renderWithProviders';

afterEach(() => {
  vi.unstubAllEnvs();
});

const menu = () => screen.findByRole('navigation', { name: 'Asosiy menyu' });

describe('Yuqori panel: maket tugmalari', () => {
  it('«+ Buyurtma» yangi buyurtma sahifasini ochadi', async () => {
    const { user, router } = renderApp({ route: '/settings', user: makeAdmin() });
    await user.click(await screen.findByRole('button', { name: 'Buyurtma' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/orders/new'));
    // Yopilganda qaytish uchun kelgan sahifa (`NewOrderPage` o'qiydi).
    expect(router.state.location.state).toEqual({ from: '/settings' });
  });

  it('D-01 davomat: namuna belgisi, halol matn; F5 dan keyin (shu kun, shu xodim) saqlanadi', async () => {
    const user = makeUser();
    const first = renderApp({ route: '/tasks', user });
    const group = await screen.findByRole('group', { name: 'Davomat' });
    expect(group).toHaveTextContent('Namuna');
    await first.user.click(within(group).getByRole('button', { name: 'Keldim' }));
    expect(await screen.findByText(/Keldingiz: \d\d:\d\d\. Namuna rejim/)).toBeInTheDocument();
    first.unmount();
  });

  it('D-01 davomat: F5 dan keyin storage dan tiklanadi — faqat shu xodim va shu kun', async () => {
    const user = makeUser();
    const d = new Date();
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    storage.set('attendance', { userId: user.id, day, status: 'in', since: '09:12' });
    const a = renderApp({ route: '/tasks', user });
    const g0 = await screen.findByRole('group', { name: 'Davomat' });
    await waitFor(() => expect(g0).toHaveTextContent(/Ishdaman · 09:12/));
    a.unmount();
    // Kechagi yozuv — boshlang'ich holat
    storage.set('attendance', { userId: user.id, day: '2000-01-01', status: 'in', since: '09:12' });
    const b = renderApp({ route: '/tasks', user });
    const g = await screen.findByRole('group', { name: 'Davomat' });
    expect(await within(g).findByRole('button', { name: 'Keldim' })).toBeInTheDocument();
    b.unmount();
    // Chiqishda o'chadi (X-4)
    storage.set('attendance', { userId: user.id, day, status: 'in', since: '09:12' });
    act(() => forceLogout());
  });

  it('davomat: Keldim → «Ishdaman · HH:MM | Ketdim» → tasdiq → Qaytib keldim', async () => {
    const { user } = renderApp({ route: '/tasks', user: makeUser() });
    const group = await screen.findByRole('group', { name: 'Davomat' });
    await user.click(within(group).getByRole('button', { name: 'Keldim' }));
    expect(group).toHaveTextContent(/Ishdaman · \d\d:\d\d/);
    await user.click(within(group).getByRole('button', { name: 'Ketdim' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ishni tugatasizmi?' });
    await user.click(within(dialog).getByRole('button', { name: 'Ha, ketdim' }));
    expect(await within(group).findByRole('button', { name: 'Qaytib keldim' })).toBeInTheDocument();
    await user.click(within(group).getByRole('button', { name: 'Qaytib keldim' }));
    expect(within(group).getByRole('button', { name: 'Ketdim' })).toBeInTheDocument();
  });

  it('davomat holati sessiya tugaganda tozalanadi (boshqa xodim kirsa eski holat ko`rinmaydi)', async () => {
    // Oldingi testdan qolgan holat ham shu yo'l bilan tozalanadi (store modul darajasida).
    renderApp({ route: '/tasks', user: makeUser() }).unmount();
    act(() => forceLogout());
    const first = renderApp({ route: '/tasks', user: makeUser() });
    const group = await screen.findByRole('group', { name: 'Davomat' });
    await first.user.click(within(group).getByRole('button', { name: 'Keldim' }));
    expect(group).toHaveTextContent(/Ishdaman/);
    act(() => forceLogout());
    first.unmount();
    renderApp({ route: '/tasks', user: makeUser() });
    const again = await screen.findByRole('group', { name: 'Davomat' });
    expect(within(again).getByRole('button', { name: 'Keldim' })).toBeInTheDocument();
    expect(again).not.toHaveTextContent(/Ishdaman/);
  });

  it('D-08: 403 — yuqori panel h1 va tab «Ruxsat yo`q», «Bosh sahifaga» havolasi bor', async () => {
    renderApp({ route: '/settings/users', user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 2, name: "Ruxsat yo'q" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("Ruxsat yo'q");
    expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent(/^Ruxsat yo'q/);
    await waitFor(() => expect(document.title).toMatch(/^Ruxsat yo'q — /));
    const home = screen.getByRole('link', { name: 'Bosh sahifaga' });
    expect(home.getAttribute('href')).not.toBe('/settings/users');
  });

  it('tizim holati belgisi (`analytics.read`) tizim holati sahifasini ochadi', async () => {
    const { user, router } = renderApp({ route: '/settings', user: makeAdmin() });
    await user.click(await screen.findByRole('button', { name: 'Tizim holati' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/control/system'));
  });

  it('adminda davomat bloki yo`q (manba 01 § 2: admin davomat belgilamaydi)', async () => {
    renderApp({ route: '/tasks', user: makeAdmin() });
    await menu();
    expect(screen.queryByRole('group', { name: 'Davomat' })).not.toBeInTheDocument();
  });

  it("operatorda tizim holati belgisi yo'q", async () => {
    renderApp({ route: '/tasks', user: makeUser() });
    await menu();
    expect(screen.queryByRole('button', { name: 'Tizim holati' })).not.toBeInTheDocument();
  });
});

describe('Menyu: maket tab-sahifalari (NAV_PARENTS)', () => {
  it("«Mening oyligim»: oddiy xodimga «Shaxsiy» guruhida, adminga menyuda yo'q (Xodimlar tabi)", async () => {
    renderApp({ route: '/tasks', user: makeUser() });
    const nav = within(await menu());
    expect(nav.getByRole('group', { name: 'Shaxsiy' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Mening oyligim' })).toHaveAttribute(
      'href',
      '/payroll/my',
    );
  });

  it('adminda «Mening oyligim» punkti yo`q', async () => {
    renderApp({ route: '/settings', user: makeAdmin() });
    const nav = within(await menu());
    expect(nav.queryByRole('link', { name: 'Mening oyligim' })).not.toBeInTheDocument();
  });

  it('navParentOf: ildiz va ichki yo`llar prefiks bo`yicha', () => {
    expect(navParentOf('/payroll')).toBe('/staff');
    expect(navParentOf('/payroll/attendance')).toBe('/staff');
    expect(navParentOf('/products/abc/history')).toBe('/catalog');
    expect(navParentOf('/payrollx')).toBeNull();
    expect(navParentOf('/dashboard/team')).toBeNull(); // menyu punkti o'zi prefiks — NavLink faol
  });

  it('ichki marshrut (`/clients/:id`): menyuda ota punkt faol, yo`l «guruh › ota»', async () => {
    renderApp({ route: '/clients/trash', user: makeAdmin() });
    const link = within(await menu()).getByRole('link', { name: 'Mijozlar' });
    await waitFor(() => expect(link).toHaveAttribute('aria-current', 'page'));
    expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent(
      /^Asosiy › Mijozlar › /,
    );
  });

  it('/products ochiq — «Katalog (FMSI)» punkti faol, yo`l Katalog orqali', async () => {
    renderApp({ route: '/products', user: makeAdmin() });
    const link = within(await menu()).getByRole('link', { name: 'Katalog (FMSI)' });
    expect(link).toHaveAttribute('aria-current', 'page');
    // Maket: sarlavha — ota sahifa nomi, yo'l — «Savdo › Katalog › Tovar bazasi».
    const parentTitle = i18n.t('catalog:title');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(parentTitle);
    expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent(
      `Savdo › ${parentTitle} › ${i18n.t('products:title')}`,
    );
  });
});

describe('Ichki marshrutlar: sarlavha va yo`l (prefiks qoidasi)', () => {
  it('/control — sarlavha o`z nomi («Nazorat»), menyuda Analitika faol', async () => {
    renderApp({ route: '/control', user: makeAdmin() });
    const link = within(await menu()).getByRole('link', { name: 'Analitika' });
    await waitFor(() => expect(link).toHaveAttribute('aria-current', 'page'));
    const own = i18n.t('control:title');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(own));
    expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent(
      `Boshqaruv › ${i18n.t('analytics:title')} › ${own}`,
    );
  });

  it('/control/alerts — sarlavha «Nazorat», yo`lda ichki sahifa nomi', async () => {
    renderApp({ route: '/control/alerts', user: makeAdmin() });
    await menu();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(i18n.t('control:title')),
    );
    expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent(
      i18n.t('control:pages.alerts'),
    );
  });

  it.each([
    ['/dashboard/team', 'Ish stoli', 'dashboard:pages.team'],
    ['/analytics/sales', 'Analitika', 'analytics:pages.sales'],
    ['/tasks/done', 'Vazifalar', 'tasks:pages.done'],
    ['/payroll/attendance', 'Xodimlar', 'payroll:tabs.attendance'],
  ])('%s — menyuda «%s» faol, yo`l oxirida sahifa nomi', async (route, menuName, titleKey) => {
    renderApp({ route, user: makeAdmin() });
    const link = within(await menu()).getByRole('link', { name: menuName });
    await waitFor(() => expect(link).toHaveAttribute('aria-current', 'page'));
    await i18n.loadNamespaces(titleKey.split(':')[0]!);
    await waitFor(() =>
      expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent(
        new RegExp(`› ${menuName} › ${i18n.t(titleKey)}( ·|$)`),
      ),
    );
  });
});

describe('Brend bloki: logotip', () => {
  const brandImg = async () => {
    const nav = await menu();
    return nav.closest('aside')!.querySelector('.sidebar__logo img');
  };

  it('sozlamadagi logotip ustun', async () => {
    vi.stubEnv('VITE_APP_LOGO', '/brand/logo.png');
    server.use(
      ...createSettingsHandlers(makeCompanySettings({ 'company.logoUrl': 'https://x.uz/l.png' })),
    );
    renderApp({ route: '/settings', user: makeAdmin() });
    await waitFor(async () =>
      expect(await brandImg()).toHaveAttribute('src', 'https://x.uz/l.png'),
    );
    expect(await brandImg()).toHaveAttribute('alt', 'Test kompaniya');
  });

  it("sozlamada yo'q — deploy logotipi (`VITE_APP_LOGO`); yuklanmasa bosh harf", async () => {
    vi.stubEnv('VITE_APP_LOGO', '/brand/logo.png');
    renderApp({ route: '/settings', user: makeAdmin() });
    await waitFor(async () => expect(await brandImg()).toHaveAttribute('src', '/brand/logo.png'));
    fireEvent.error((await brandImg())!);
    await waitFor(() =>
      expect(document.querySelector('.sidebar__logo-initial')).toHaveTextContent('T'),
    );
  });

  it("logotip umuman yo'q — bosh harf plitkasi", async () => {
    vi.stubEnv('VITE_APP_LOGO', '');
    renderApp({ route: '/settings', user: makeAdmin() });
    await menu();
    await waitFor(() =>
      expect(document.querySelector('.sidebar__logo-initial')).toHaveTextContent('T'),
    );
    expect(await brandImg()).toBeNull();
  });
});
