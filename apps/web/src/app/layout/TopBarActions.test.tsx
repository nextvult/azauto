import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API,
  createAttendanceHandlers,
  createSettingsHandlers,
  createSystemSummaryHandlers,
  http,
  HttpResponse,
  makeAdmin,
  makeCompanySettings,
  makeUser,
  server,
} from '@/test';
import { navParentOf } from '@/app/router';
import { i18n } from '@/i18n';
import { renderApp } from '@/test/renderWithProviders';

afterEach(() => {
  vi.unstubAllEnvs();
});

const menu = () => screen.findByRole('navigation', { name: 'Asosiy menyu' });

/** `POST /attendance/check-in|out` javobi (`attendanceMarkSchema`). */
const markJson = (kind: 'IN' | 'OUT', at: string) => ({
  id: '01a2a226-0000-7000-8000-000000000001',
  userId: '01a2a226-0000-7000-8000-000000000002',
  date: at.slice(0, 10),
  at,
  kind,
  method: 'MANUAL_NETWORK',
  deviceType: 'WEB',
  ip: '127.0.0.1',
  lat: null,
  lng: null,
  accuracyM: null,
  distanceM: null,
  locationId: null,
  locationName: null,
  comment: null,
  createdById: null,
  createdAt: at,
  deletedAt: null,
  deletedById: null,
});

describe('Yuqori panel: maket tugmalari', () => {
  it('«+ Buyurtma» yangi buyurtma sahifasini ochadi', async () => {
    const { user, router } = renderApp({ route: '/settings', user: makeAdmin() });
    await user.click(await screen.findByRole('button', { name: 'Buyurtma' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/orders/new'));
    // Yopilganda qaytish uchun kelgan sahifa (`NewOrderPage` o'qiydi).
    expect(router.state.location.state).toEqual({ from: '/settings' });
  });

  it('davomat: «Ishga keldim» → serverga check-in → «Ishdaman · HH:MM | Ketdim»', async () => {
    let state = { tracked: true, zoneConfigured: true, open: false, leftToday: false } as Record<
      string,
      unknown
    >;
    const at = '2026-12-23T04:05:00.000Z';
    server.use(
      http.get(`${API}/attendance/me`, () => HttpResponse.json(state)),
      http.post(`${API}/attendance/check-in`, () => {
        state = { ...state, open: true, since: at };
        return HttpResponse.json(markJson('IN', at), { status: 201 });
      }),
    );
    const { user } = renderApp({ route: '/tasks', user: makeUser() });
    const group = await screen.findByRole('group', { name: 'Davomat' });
    expect(group).not.toHaveTextContent('Namuna');
    await user.click(within(group).getByRole('button', { name: 'Ishga keldim' }));
    expect(await screen.findByText(/Keldingiz: \d\d:\d\d/)).toBeInTheDocument();
    await waitFor(() => expect(group).toHaveTextContent(/Ishdaman · \d\d:\d\d/));
    expect(within(group).getByRole('button', { name: 'Ketdim' })).toBeInTheDocument();
  });

  it('davomat: «Ketdim» tasdiq so`raydi → check-out → «Qaytib keldim»', async () => {
    let state = {
      tracked: true,
      zoneConfigured: true,
      open: true,
      since: '2026-12-23T04:05:00.000Z',
      leftToday: false,
    } as Record<string, unknown>;
    let outCalls = 0;
    server.use(
      http.get(`${API}/attendance/me`, () => HttpResponse.json(state)),
      http.post(`${API}/attendance/check-out`, () => {
        outCalls += 1;
        state = { ...state, open: false, since: undefined, leftToday: true };
        return HttpResponse.json(markJson('OUT', '2026-12-23T13:00:00.000Z'), { status: 201 });
      }),
    );
    const { user } = renderApp({ route: '/tasks', user: makeUser() });
    const group = await screen.findByRole('group', { name: 'Davomat' });
    await user.click(await within(group).findByRole('button', { name: 'Ketdim' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ishni tugatyapsizmi?' });
    expect(outCalls).toBe(0);
    await user.click(within(dialog).getByRole('button', { name: 'Ha, ketdim' }));
    expect(await within(group).findByRole('button', { name: 'Qaytib keldim' })).toBeInTheDocument();
    expect(outCalls).toBe(1);
  });

  it('davomat: do`kon internetida emas va GPS yo`q — tushunarli xato (5.8.4)', async () => {
    server.use(
      http.post(`${API}/attendance/check-in`, () =>
        HttpResponse.json(
          { error: { code: 'ATTENDANCE_NOT_IN_ZONE', message: 'x' } },
          { status: 409 },
        ),
      ),
    );
    const { user } = renderApp({ route: '/tasks', user: makeUser() });
    const group = await screen.findByRole('group', { name: 'Davomat' });
    await user.click(within(group).getByRole('button', { name: 'Ishga keldim' }));
    expect(
      await screen.findByText("Do'kon internetida emassiz. Telefonda joylashuvga ruxsat bering"),
    ).toBeInTheDocument();
  });

  it('davomat: rol kuzatilmasa (`tracked: false`) blok ko`rinmaydi', async () => {
    server.use(...createAttendanceHandlers({ tracked: false }));
    renderApp({ route: '/tasks', user: makeUser() });
    await menu();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('group', { name: 'Davomat' })).not.toBeInTheDocument();
  });

  it('D-08: 403 — yuqori panel h1 va tab «Ruxsat yo`q», «Bosh sahifaga» havolasi bor', async () => {
    renderApp({ route: '/settings/users', user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 2, name: "Ruxsat yo'q" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("Ruxsat yo'q");
    // F.1.5: nom takrorlanmaydi — yo'l (breadcrumb) chiqmaydi.
    expect(screen.queryByRole('navigation', { name: 'Joylashuv' })).not.toBeInTheDocument();
    await waitFor(() => expect(document.title).toMatch(/^Ruxsat yo'q — /));
    const home = screen.getByRole('link', { name: 'Bosh sahifaga' });
    expect(home.getAttribute('href')).not.toBe('/settings/users');
  });

  it('tizim holati belgisi (`monitor.read`, muammo bo`lsa) soni bilan, /settings/system ni ochadi', async () => {
    server.use(...createSystemSummaryHandlers({ overall: 'WARN', warn: 2 }));
    const { user, router } = renderApp({ route: '/settings', user: makeAdmin() });
    const badge = await screen.findByRole('button', { name: 'Tizim holati: 2' });
    expect(badge).toHaveTextContent('2');
    await user.click(badge);
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/system'));
  });

  it('tizim holati belgisi muammo bo`lmasa ko`rinmaydi (manba 01: 3.2)', async () => {
    renderApp({ route: '/tasks', user: makeAdmin() });
    await menu();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /^Tizim holati/ })).not.toBeInTheDocument();
  });

  it('adminda davomat bloki yo`q (manba 01 § 2: admin davomat belgilamaydi)', async () => {
    renderApp({ route: '/tasks', user: makeAdmin() });
    await menu();
    expect(screen.queryByRole('group', { name: 'Davomat' })).not.toBeInTheDocument();
  });

  it("operatorda tizim holati belgisi yo'q", async () => {
    renderApp({ route: '/tasks', user: makeUser() });
    await menu();
    expect(screen.queryByRole('button', { name: /^Tizim holati/ })).not.toBeInTheDocument();
  });
});

describe('Menyu: maket tab-sahifalari (NAV_PARENTS)', () => {
  it("«Mening oyligim»: oddiy xodimga «Shaxsiy» guruhida, adminga menyuda yo'q (Xodimlar tabi)", async () => {
    renderApp({ route: '/tasks', user: makeUser() });
    const nav = within(await menu());
    expect(nav.getByRole('group', { name: 'Shaxsiy' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Mening oyligim' })).toHaveAttribute(
      'href',
      '/staff/payroll',
    );
  });

  it('adminda «Mening oyligim» punkti yo`q', async () => {
    renderApp({ route: '/settings', user: makeAdmin() });
    const nav = within(await menu());
    expect(nav.queryByRole('link', { name: 'Mening oyligim' })).not.toBeInTheDocument();
  });

  it('navParentOf: ildiz va ichki yo`llar prefiks bo`yicha', () => {
    expect(navParentOf('/products/abc/history')).toBeNull(); // o'zi menyu punkti
    expect(navParentOf('/staff/payroll')).toBeNull(); // o'zi menyu punkti (Shaxsiy)
    expect(navParentOf('/payroll')).toBeNull(); // eski tab-sahifa olib tashlandi (F.8.2)
    expect(navParentOf('/analytics')).toBeNull(); // o'zi menyu punkti
  });

  it('ichki marshrut (`/clients/:id`): menyuda ota punkt faol, yo`l «guruh › ota»', async () => {
    renderApp({ route: '/clients/trash', user: makeAdmin() });
    const link = within(await menu()).getByRole('link', { name: 'Mijozlar' });
    await waitFor(() => expect(link).toHaveAttribute('aria-current', 'page'));
    expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent(/^Mijozlar › /);
  });

  it('/products ochiq — «Tovar bazasi» o`zi menyu punkti, yo`l «Savdo › Tovar bazasi»', async () => {
    renderApp({ route: '/products', user: makeAdmin() });
    const title = i18n.t('products:title');
    const link = within(await menu()).getByRole('link', { name: title });
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
    // F.1.5: nom takrorlanmaydi — menyu sahifasida yo'l (breadcrumb) yo'q.
    expect(screen.queryByRole('navigation', { name: 'Joylashuv' })).not.toBeInTheDocument();
  });
});

describe('Ichki marshrutlar: sarlavha va yo`l (prefiks qoidasi)', () => {
  it.each([
    ['/settings/system', 'Sozlamalar', 'settings:sections.system.title'],
    ['/tasks/done', 'Vazifalar', 'tasks:pages.done'],
  ])('%s — menyuda «%s» faol, yo`l oxirida sahifa nomi', async (route, menuName, titleKey) => {
    renderApp({ route, user: makeAdmin() });
    const link = within(await menu()).getByRole('link', { name: menuName });
    await waitFor(() => expect(link).toHaveAttribute('aria-current', 'page'));
    await i18n.loadNamespaces(titleKey.split(':')[0]!);
    await waitFor(() =>
      expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent(
        new RegExp(`^${menuName} › ${i18n.t(titleKey)}$`),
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
