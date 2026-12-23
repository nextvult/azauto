import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, Link, Outlet, type RouteObject } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import { setReloadPage } from '@/app/layout/useBanners';
import { AppRouterGate, SessionEffects } from '@/app/providers';
import {
  filterNavItems,
  getNavItems,
  page,
  routes,
  type NavItem,
  type RouteHandle,
} from '@/app/router';
import { Shell } from '@/app/layout/Shell';
import { TopBarPortal } from '@/app/layout/TopBarPortal';
import { RouteErrorBoundary } from '@/app/pages/RouteErrorBoundary';
import { useAuthStore } from '@/auth/authStore';
import { boot, forceLogout, setNavigate } from '@/auth/session';
import { ApiError } from '@/api/errors';
import { i18n } from '@/i18n';
import { storage } from '@/lib/storage';
import { setSocketFactory, type AppSocket } from '@/realtime/socket';
import {
  API,
  TestI18n,
  createMockSocket,
  createTestQueryClient,
  http,
  HttpResponse,
  createBadgesHandlers,
  makeAdmin,
  makeUser,
  refreshUnauthorized,
  server,
  setViewportWidth,
} from '@/test';
import { renderApp, renderRoutes } from '@/test/renderWithProviders';

/** Boot darvozasi bilan butun ilova (main.tsx dagidek, faqat memory router). */
function renderBootingApp(route = '/') {
  const queryClient = createTestQueryClient();
  setQueryClient(queryClient);
  const socket = createMockSocket();
  setSocketFactory(() => socket as unknown as AppSocket);
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  setNavigate((to, opts) => void router.navigate(to, opts));
  useAuthStore.setState({ status: 'booting' });
  render(
    <QueryClientProvider client={queryClient}>
      <TestI18n>
        <SessionEffects />
        <AppRouterGate router={router} />
      </TestI18n>
    </QueryClientProvider>,
  );
  return { router, socket };
}

describe('T10: boot', () => {
  it('T10: booting paytida faqat spinner, cookie bor → me → shell', async () => {
    let releaseRefresh!: () => void;
    const gate = new Promise<void>((r) => (releaseRefresh = r));
    server.use(
      http.post(`${API}/auth/refresh`, async () => {
        await gate;
        return HttpResponse.json({ accessToken: 'a.b.c', expiresIn: 900 });
      }),
    );
    const { router, socket } = renderBootingApp('/');
    const bootDone = boot();

    // F.4.2: marshrutlar chizilmaydi — faqat yuklanish ko'rsatkichi.
    expect(screen.getByRole('progressbar', { name: 'Yuklanmoqda…' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tizimga kirish' })).not.toBeInTheDocument();

    releaseRefresh();
    await act(() => bootDone);

    expect(await screen.findByRole('heading', { level: 1, name: 'Ish stoli' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Asosiy menyu' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/'); // F.16.11 bosh sahifa — Ish stoli `/`
    await waitFor(() => expect(socket.connected).toBe(true)); // F.6.1
  });

  it("T10: cookie yo'q → /login, xato matni yo'q", async () => {
    server.use(refreshUnauthorized());
    const { router, socket } = renderBootingApp('/deals');
    await act(() => boot());

    expect(await screen.findByRole('heading', { name: 'Tizimga kirish' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(socket.connected).toBe(false);
  });
});

describe('T6: login sahifasi sababi (ko`rinish qismi)', () => {
  it('T6: /login?reason=replaced ogohlantirish matni', async () => {
    renderApp({ route: '/login?reason=replaced', user: null });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Bu login bilan boshqa kompyuterdan kirildi, shuning uchun bu yerdagi sessiya yopildi.',
    );
  });

  it('T6: /login?reason=revoked', async () => {
    renderApp({ route: '/login?reason=revoked', user: null });
    expect(await screen.findByRole('alert')).toHaveTextContent('Sessiya yopildi. Qayta kiring.');
  });

  it('sessiya server tomonidan yopilsa (forceLogout) — /login?reason=revoked saqlanadi', async () => {
    const { router } = renderApp({ route: '/deals' });
    await screen.findByRole('heading', { level: 1, name: 'Savdo' });
    act(() => forceLogout('AUTH_SESSION_REVOKED'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sessiya yopildi. Qayta kiring.');
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toBe('?reason=revoked');
  });

  it('authenticated foydalanuvchi /login dan bosh sahifaga', async () => {
    const { router } = renderApp({ route: '/login' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Ish stoli' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('kirmagan xodim himoyalangan sahifadan /login ga', async () => {
    const { router } = renderApp({ route: '/deals', user: null });
    expect(await screen.findByRole('heading', { name: 'Tizimga kirish' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });
});

/** Ruxsatli marshrut va menyu punkti bilan sinov jadvali (haqiqiy Shell + guard'lar). */
function guardedRoutes(handle: RouteHandle, el = <p>maxfiy sahifa</p>): RouteObject[] {
  return [
    {
      element: <Shell />,
      children: [
        {
          path: 'deals',
          element: <p>savdo</p>,
          handle: { title: 'nav:deals', nav: { group: 'sales', order: 30 } },
        },
        { path: 'secret', element: el, handle: { title: 'nav:settings', ...handle } },
      ],
    },
  ];
}

describe('T11: marshrut va menyu ruxsati', () => {
  it("T11: ruxsatsiz marshrut → 403 sahifa, URL o'zgarmaydi", async () => {
    const { router } = renderRoutes(guardedRoutes({ permission: 'settings.manage' }), {
      route: '/secret',
    });
    expect(
      await screen.findByRole('heading', { level: 2, name: "Ruxsat yo'q" }),
    ).toBeInTheDocument();
    expect(screen.queryByText('maxfiy sahifa')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/secret');
  });

  it('T11: admin (ruxsati bor) sahifani ko`radi', async () => {
    renderRoutes(guardedRoutes({ permission: 'settings.manage' }), {
      route: '/secret',
      user: makeAdmin(),
    });
    expect(await screen.findByText('maxfiy sahifa')).toBeInTheDocument();
  });

  it('T11: anyOf — bittasi yetarli; permission massivi — hammasi kerak', async () => {
    renderRoutes(guardedRoutes({ anyOf: ['settings.read', 'settings.manage'] }), {
      route: '/secret',
      permissions: ['settings.read'],
    });
    expect(await screen.findByText('maxfiy sahifa')).toBeInTheDocument();
    cleanup();
    renderRoutes(guardedRoutes({ permission: ['settings.read', 'settings.manage'] }), {
      route: '/secret',
      permissions: ['settings.read'],
    });
    expect(
      await screen.findByRole('heading', { level: 2, name: "Ruxsat yo'q" }),
    ).toBeInTheDocument();
  });

  it("T11: menyuda ruxsatsiz punkt yo'q (guard bilan bir xil filtr)", () => {
    const items: NavItem[] = [
      { path: '/deals', handle: { nav: { group: 'sales', order: 30 } } },
      {
        path: '/settings',
        handle: { permission: 'settings.manage', nav: { group: 'manage', order: 120 } },
      },
      {
        path: '/retail-only',
        handle: { segments: ['RETAIL'], nav: { group: 'sales', order: 40 } },
      },
      { path: '/settings/ai', handle: { desktopOnly: true, nav: { group: 'manage', order: 121 } } },
    ];
    const op = new Set(makeUser().permissions);
    const admin = new Set(makeAdmin().permissions);
    const paths = (ctx: Parameters<typeof filterNavItems>[1]) =>
      filterNavItems(items, ctx).map((i) => i.path);
    expect(paths({ permissions: op, segment: 'RETAIL', isMobile: false })).toEqual([
      '/deals',
      '/retail-only',
      '/settings/ai',
    ]);
    expect(paths({ permissions: admin, segment: 'WHOLESALE', isMobile: true })).toEqual([
      '/deals',
      '/settings',
    ]);
  });

  it('T11: Sidebar menyusi jadvaldan — /deals havolasi', async () => {
    renderApp({ route: '/deals' });
    const nav = await screen.findByRole('navigation', { name: 'Asosiy menyu' });
    expect(within(nav).getByRole('link', { name: 'Savdo' })).toHaveAttribute('href', '/deals');
  });

  it('T11: getNavItems — jadvaldagi `handle.nav` li marshrutlar', () => {
    expect(getNavItems().map((i) => i.path)).toContain('/deals');
  });

  it("noma'lum manzil — «Sahifa topilmadi» (kirgan xodimga Shell ichida)", async () => {
    renderApp({ route: '/yoq-sahifa' });
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Sahifa topilmadi' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Asosiy menyu' })).toBeInTheDocument();
  });

  it('desktopOnly: telefonda «Bu bo`lim faqat kompyuterda»', async () => {
    setViewportWidth(400);
    renderRoutes(guardedRoutes({ desktopOnly: true }), { route: '/secret', user: makeAdmin() });
    expect(
      await screen.findByRole('heading', { name: "Bu bo'lim faqat kompyuterda" }),
    ).toBeInTheDocument();
    expect(screen.queryByText('maxfiy sahifa')).not.toBeInTheDocument();
  });
});

describe('Shell: yuqori panel va xodim menyusi', () => {
  it('a11y: birinchi Tab — «Asosiy mazmunga o‘tish», bosilsa fokus <main> ga; tab sarlavhasi', async () => {
    const { user } = renderApp({ route: '/deals' });
    await screen.findByRole('navigation', { name: 'Asosiy menyu' });
    await user.tab();
    const skip = screen.getByRole('link', { name: "Asosiy mazmunga o'tish" });
    expect(skip).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('main')).toHaveFocus();
    await waitFor(() => expect(document.title).toMatch(/^Savdo — /));
  });

  it('mod+k qidiruvga fokus, Esc tozalaydi', async () => {
    const { user } = renderApp({ route: '/deals' });
    const search = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await user.keyboard('{Control>}k{/Control}');
    expect(search).toHaveFocus();
    await user.type(search, 'ali');
    expect(search).toHaveValue('ali');
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(search).not.toHaveFocus();
  });

  it('rol nomi i18n dan; Chiqish logout ni chaqiradi', async () => {
    const logout = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(http.post(`${API}/auth/logout`, logout));
    const me = makeUser({ name: 'Ali Valiyev', role: 'OPERATOR' });
    const { user, router } = renderApp({ route: '/deals', user: me });
    await user.click(await screen.findByRole('button', { name: 'Ali Valiyev' }));
    const panel = screen.getByRole('group', { name: 'Xodim menyusi' });
    expect(within(panel).getByText('Operator')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(useAuthStore.getState().status).toBe('anonymous');
  });

  it("tema almashadi: data-theme va storage (standart yorug')", async () => {
    const { user } = renderApp({ route: '/deals' });
    expect(document.documentElement.dataset.theme).toBe('light');
    await user.click(await screen.findByRole('button', { name: /^Xodim/ }));
    const themeGroup = screen.getByRole('group', { name: 'Mavzu' });
    expect(within(themeGroup).getByRole('button', { name: "Yorug'" })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const dark = within(themeGroup).getByRole('button', { name: "Qorong'i" });
    // Bir kadrga `data-theme-switching` (rang transition'lari o'chadi) — keyingi kadrda olinadi
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    await user.click(dark);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement).toHaveAttribute('data-theme-switching');
    raf.mockRestore();
    for (const cb of frames.splice(0)) cb(0);
    expect(document.documentElement).not.toHaveAttribute('data-theme-switching');
    expect(storage.get('theme')).toBe('dark');
    expect(dark).toHaveAttribute('aria-pressed', 'true');
  });

  it("tema «Tizim»: OS sozlamasi bo'yicha (prefers-color-scheme), tanlov storage'da", async () => {
    const mm = vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('dark'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          onchange: null,
          dispatchEvent: () => false,
        }) as MediaQueryList,
    );
    const { user } = renderApp({ route: '/deals' });
    await user.click(await screen.findByRole('button', { name: /^Xodim/ }));
    await user.click(
      within(screen.getByRole('group', { name: 'Mavzu' })).getByRole('button', { name: 'Tizim' }),
    );
    expect(storage.get('theme')).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
    mm.mockRestore();
  });

  it('ovoz tanlovi storage da saqlanadi', async () => {
    const { user } = renderApp({ route: '/deals' });
    await user.click(await screen.findByRole('button', { name: /^Xodim/ }));
    await user.click(screen.getByRole('checkbox', { name: 'Ovozli bildirishnoma' }));
    expect(storage.get('sound')).toBe(true);
  });

  it("menyu yig'ilishi saqlanadi va qayta ochilganda tiklanadi", async () => {
    const { user, unmount } = renderApp({ route: '/deals' });
    await user.click(await screen.findByRole('button', { name: "Menyuni yig'ish" }));
    expect(storage.get('menuCollapsed')).toBe(true);
    expect(screen.getByRole('button', { name: 'Menyuni yoyish' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    unmount();
    renderApp({ route: '/deals' });
    expect(await screen.findByRole('button', { name: 'Menyuni yoyish' })).toBeInTheDocument();
    // Yig'ilganda ham punkt nomi ekran o'qish moslamasiga ko'rinadi.
    expect(screen.getByRole('link', { name: 'Savdo' })).toBeInTheDocument();
  });

  it("telefonda chap menyu o'rniga pastki tab panel: 4 bo'lim va «Yana» (F.16.23)", async () => {
    setViewportWidth(400);
    server.use(...createBadgesHandlers({ conversationsUnread: 7 }));
    const { user } = renderApp({ route: '/deals' });
    const nav = await screen.findByRole('navigation', { name: 'Asosiy menyu' });
    expect(nav.closest('aside')).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Savdo' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await waitFor(() =>
      expect(within(nav).getByRole('link', { name: /Suhbatlar/ })).toHaveTextContent('7'),
    );
    expect(within(nav).getAllByRole('link')).toHaveLength(4);
    await user.click(within(nav).getByRole('button', { name: 'Yana' }));
    const sheet = await screen.findByRole('dialog', { name: 'Yana' });
    await user.click(within(sheet).getByRole('link', { name: 'Ish stoli' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Yana' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: "Menyuni yig'ish" })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Joylashuv' })).not.toBeInTheDocument();
    // Kompyuterdagi tanlov o'zgarmaydi.
    expect(storage.get('menuCollapsed')).toBeNull();
  });

  it("telefonda yuqori panelda faqat nom, qidiruv, qo'ng'iroq; xodim menyusi va «+ Buyurtma» — «Yana» varag'ida", async () => {
    setViewportWidth(400);
    const logout = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(http.post(`${API}/auth/logout`, logout));
    const me = makeAdmin({ name: 'Ali Valiyev' });
    const { user, router } = renderApp({ route: '/deals', user: me });
    const header = (await screen.findByRole('heading', { level: 1, name: 'Savdo' })).closest(
      'header',
    )!;
    expect(within(header).queryByRole('button', { name: 'Ali Valiyev' })).toBeNull();
    expect(within(header).queryByRole('button', { name: /Buyurtma/ })).toBeNull();
    expect(within(header).getByRole('button', { name: 'Qidiruv' })).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Asosiy menyu' });
    await user.click(within(nav).getByRole('button', { name: 'Yana' }));
    const sheet = await screen.findByRole('dialog', { name: 'Yana' });
    expect(within(sheet).getByRole('button', { name: /Buyurtma/ })).toBeInTheDocument();
    // Xodim qatori bosilsa xodim menyusi bandlari ochiladi.
    const who = within(sheet).getByRole('button', { name: /Ali Valiyev/ });
    expect(who).toHaveAttribute('aria-expanded', 'false');
    expect(within(sheet).queryByRole('button', { name: 'Chiqish' })).toBeNull();
    await user.click(who);
    const menu = within(sheet).getByRole('group', { name: 'Xodim menyusi' });
    expect(within(menu).getByRole('button', { name: 'Mening akkauntim' })).toBeInTheDocument();
    expect(within(menu).getByRole('group', { name: 'Mavzu' })).toBeInTheDocument();
    await user.click(within(menu).getByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it("telefonda «Yana» → «+ Buyurtma»: varaq yopiladi, yangi buyurtma sahifasiga o'tadi", async () => {
    setViewportWidth(400);
    const { user, router } = renderApp({ route: '/deals', user: makeAdmin() });
    const nav = await screen.findByRole('navigation', { name: 'Asosiy menyu' });
    await user.click(within(nav).getByRole('button', { name: 'Yana' }));
    const sheet = await screen.findByRole('dialog', { name: 'Yana' });
    await user.click(within(sheet).getByRole('button', { name: /Buyurtma/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/orders/new'));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Yana' })).not.toBeInTheDocument(),
    );
  });

  it('telefonda qidiruv tugma bilan ochiladi; Esc yopadi va fokus tugmaga', async () => {
    setViewportWidth(400);
    const { user } = renderApp({ route: '/settings/company', user: makeAdmin() });
    const toggle = await screen.findByRole('button', { name: 'Qidiruv' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: 'Qidiruv' })).not.toBeInTheDocument();
    await user.click(toggle);
    const search = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await waitFor(() => expect(search).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('combobox', { name: 'Qidiruv' })).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
    // Ctrl+K telefonda ham maydonni ochadi.
    await user.keyboard('{Control>}k{/Control}');
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Qidiruv' })).toHaveFocus());
  });

  it("kompyuter kengligida menyu yoyiq: nomlar ko'rinadi, yig'ish tugmasi bor", async () => {
    renderApp({ route: '/deals' });
    expect(await screen.findByRole('link', { name: 'Savdo' })).toHaveTextContent(/^Savdo$/);
    expect(screen.getByRole('button', { name: "Menyuni yig'ish" })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Asosiy menyu' })).not.toBeInTheDocument();
  });

  it("tor ekranda (≤1100) qidiruv tugma bilan ochiladi va bo'sh holda fokus ketsa yopiladi", async () => {
    setViewportWidth(1024);
    const { user } = renderApp({ route: '/settings/company', user: makeAdmin() });
    const toggle = await screen.findByRole('button', { name: 'Qidiruv' });
    expect(screen.queryByRole('combobox', { name: 'Qidiruv' })).not.toBeInTheDocument();
    await user.click(toggle);
    const search = await screen.findByRole('combobox', { name: 'Qidiruv' });
    await waitFor(() => expect(search).toHaveFocus());
    act(() => search.blur());
    expect(screen.queryByRole('combobox', { name: 'Qidiruv' })).not.toBeInTheDocument();
    // Yo'l (breadcrumb) telefondan kengroq ekranda qoladi.
    expect(await screen.findByRole('navigation', { name: 'Joylashuv' })).toBeInTheDocument();
  });

  it("breadcrumb: menyu sahifasida nom takrorlanmaydi, guruh va savdo turi yo'lga kirmaydi (F.1.5)", async () => {
    renderApp({ route: '/deals' });
    await screen.findByRole('heading', { level: 1, name: 'Savdo' });
    expect(screen.queryByRole('navigation', { name: 'Joylashuv' })).not.toBeInTheDocument();
  });

  it('breadcrumb: ichki sozlama sahifasida faqat «Sozlamalar › bo`lim»', async () => {
    renderApp({ route: '/settings/company', user: makeAdmin() });
    const crumbs = await screen.findByRole('navigation', { name: 'Joylashuv' });
    await waitFor(() => expect(crumbs).toHaveTextContent(/^Sozlamalar › Kompaniya$/));
  });

  it("yig'ilgan menyuda punktlar ko'rinadi (ikonka, nom esa ekran o'qish moslamasiga)", async () => {
    storage.set('menuCollapsed', true);
    renderApp({ route: '/deals' });
    const link = await screen.findByRole('link', { name: 'Savdo' });
    expect(link).toHaveTextContent(/^Savdo$/);
    expect(link.querySelector('svg[aria-hidden="true"]')).toHaveAttribute('data-icon', 'deals');
    // Yig'ish tugmasi — faqat ikonka, nomi `aria-label` da.
    expect(screen.getByRole('button', { name: 'Menyuni yoyish' })).toHaveTextContent(/^$/);
  });

  it('menyu yuqorisida (brend bloki) kompaniya nomi (sozlamadan) va joriy bo`lim', async () => {
    renderApp({ route: '/deals' });
    expect(await screen.findByText('Test kompaniya')).toBeInTheDocument();
    expect(screen.getByText(/Joriy bo'lim/).parentElement).toHaveTextContent('Dona');
  });
});

describe('TopBarPortal', () => {
  it('sahifa almashtirgichi yuqori panelda chiziladi (alohida qator emas)', async () => {
    renderRoutes(
      guardedRoutes(
        {},
        <TopBarPortal>
          <button type="button">Dona</button>
        </TopBarPortal>,
      ),
      { route: '/secret', user: makeAdmin() },
    );
    const btn = await screen.findByRole('button', { name: 'Dona' });
    expect(btn.closest('header.topbar')).not.toBeNull();
    expect(btn.closest('main')).toBeNull();
  });
});

describe('T24: til', () => {
  it('T24: uz/ru qayta yuklamasdan almashadi va storage da saqlanadi', async () => {
    const { user } = renderApp({ route: '/deals' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Savdo' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Xodim/ }));
    await user.click(screen.getByRole('button', { name: 'RU' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Продажи' })).toBeInTheDocument();
    expect(storage.get('locale')).toBe('ru');
    expect(screen.getByRole('button', { name: 'RU' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('RouteErrorBoundary', () => {
  it('«Nimadir xato ketdi» + requestId + qayta urinish', async () => {
    let fail = true;
    function Boom(): ReactNode {
      if (fail) throw new ApiError({ status: 500, code: 'INTERNAL', requestId: 'req-42' });
      return <p>tiklandi</p>;
    }
    const r = createMemoryRouter(
      [{ path: '/', element: <Boom />, errorElement: <RouteErrorBoundary /> }],
      { initialEntries: ['/'] },
    );
    const { RouterProvider } = await import('react-router/dom');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <TestI18n>
        <RouterProvider router={r} />
      </TestI18n>,
    );
    expect(await screen.findByText('Nimadir xato ketdi')).toBeInTheDocument();
    expect(screen.getByText(/req-42/)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByText('tiklandi')).toBeInTheDocument();
  });

  it('lazy sahifa (page) handle.preload va errorElement oladi', () => {
    const load = () => Promise.resolve({ default: () => null });
    const r = page(load, { title: 'nav:deals' });
    expect((r.handle as RouteHandle).preload).toBe(load);
    expect(r.errorElement).toBeTruthy();
  });

  it("page(): sarlavha namespace'i va `handle.namespaces` chunk bilan birga yuklanadi", async () => {
    const spy = vi.spyOn(i18n, 'loadNamespaces');
    try {
      const r = page(() => Promise.resolve({ default: () => null }), {
        title: 'nav:deals',
        namespaces: ['deals', 'nav', 'dealsUnsorted'],
      });
      await (r.lazy as () => Promise<unknown>)();
      expect(spy).toHaveBeenCalledWith(['nav', 'deals', 'dealsUnsorted']);
    } finally {
      spy.mockRestore();
    }
  });

  it("sahifa chunk'i yuklanmasa: qobiq joyida, xato sahifasi; qayta urinish sahifani qayta yuklaydi", async () => {
    // Jonli sinov: `lazy` rad etilganda router butun daraxtni kesib, bo'sh ekran qolardi.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reload = vi.fn();
    setReloadPage(reload);
    try {
      const r = createMemoryRouter(
        [
          {
            id: 'root',
            errorElement: <RouteErrorBoundary />,
            children: [
              {
                path: '/',
                element: (
                  <div>
                    <p>QOBIQ</p>
                    <Link to="/a">bor</Link>
                    <Outlet />
                  </div>
                ),
                children: [
                  {
                    path: 'a',
                    ...page(() =>
                      Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
                    ),
                  },
                ],
              },
            ],
          },
        ],
        { initialEntries: ['/'] },
      );
      const { RouterProvider } = await import('react-router/dom');
      render(
        <TestI18n>
          <RouterProvider router={r} />
        </TestI18n>,
      );
      await userEvent.click(await screen.findByRole('link', { name: 'bor' }));
      expect(await screen.findByText('Nimadir xato ketdi')).toBeInTheDocument();
      expect(screen.getByText('QOBIQ')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
      await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    } finally {
      setReloadPage(null);
    }
  });
});

describe('admin', () => {
  it('admin rol nomi i18n lug`atidan', async () => {
    const { user } = renderApp({ route: '/deals', user: makeAdmin({ name: 'Bosh' }) });
    await user.click(await screen.findByRole('button', { name: 'Bosh' }));
    const panel = screen.getByRole('group', { name: 'Xodim menyusi' });
    expect(within(panel).getByText('Admin')).toBeInTheDocument();
  });
});
