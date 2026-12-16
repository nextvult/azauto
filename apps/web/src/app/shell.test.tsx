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

    expect(await screen.findByRole('heading', { level: 1, name: 'Savdo' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Asosiy menyu' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/deals'); // F.16.11 bosh sahifa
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
    expect(await screen.findByRole('heading', { level: 1, name: 'Savdo' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/deals');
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
    expect(await screen.findByRole('heading', { name: "Ruxsat yo'q" })).toBeInTheDocument();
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
    expect(await screen.findByRole('heading', { name: "Ruxsat yo'q" })).toBeInTheDocument();
  });

  it("T11: menyuda ruxsatsiz punkt yo'q (guard bilan bir xil filtr)", () => {
    const items: NavItem[] = [
      { path: '/deals', handle: { nav: { group: 'sales', order: 30 } } },
      {
        path: '/settings',
        handle: { permission: 'settings.manage', nav: { group: 'manage', order: 120 } },
      },
      { path: '/post-calc', handle: { segments: ['RETAIL'], nav: { group: 'sales', order: 40 } } },
      { path: '/settings/ai', handle: { desktopOnly: true, nav: { group: 'manage', order: 121 } } },
    ];
    const op = new Set(makeUser().permissions);
    const admin = new Set(makeAdmin().permissions);
    const paths = (ctx: Parameters<typeof filterNavItems>[1]) =>
      filterNavItems(items, ctx).map((i) => i.path);
    expect(paths({ permissions: op, segment: 'RETAIL', isMobile: false })).toEqual([
      '/deals',
      '/post-calc',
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
    const search = await screen.findByRole('searchbox', { name: 'Qidiruv' });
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

  it("tema almashadi: data-theme va storage (standart qorong'i)", async () => {
    const { user } = renderApp({ route: '/deals' });
    expect(document.documentElement.dataset.theme).toBe('dark');
    await user.click(await screen.findByRole('button', { name: /^Xodim/ }));
    const dark = screen.getByRole('checkbox', { name: "Qorong'i fon" });
    expect(dark).toBeChecked();
    // Bir kadrga `data-theme-switching` (rang transition'lari o'chadi) — keyingi kadrda olinadi
    const frames: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    await user.click(dark);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement).toHaveAttribute('data-theme-switching');
    raf.mockRestore();
    for (const cb of frames.splice(0)) cb(0);
    expect(document.documentElement).not.toHaveAttribute('data-theme-switching');
    expect(storage.get('theme')).toBe('light');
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

  it("telefonda menyu ustun emas: yopiq panel + tugma (yig'ish tugmasi yo'q, yo'l yashirin)", async () => {
    setViewportWidth(400);
    renderApp({ route: '/deals' });
    const toggle = await screen.findByRole('button', { name: 'Menyuni ochish' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const panel = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(panel).toHaveAttribute('hidden');
    expect(screen.queryByRole('link', { name: 'Savdo' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "Menyuni yig'ish" })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Joylashuv' })).not.toBeInTheDocument();
    expect(storage.get('menuCollapsed')).toBeNull();
  });

  it('telefon paneli: to`liq nomlar va sanoqlar, fokus ichida, fon qulflangan; Esc yopadi va fokus tugmaga', async () => {
    setViewportWidth(400);
    storage.set('menuCollapsed', true); // kompyuterdagi tanlov telefon panelida nomlarni kesmaydi
    server.use(...createBadgesHandlers({ conversationsUnread: 7 }));
    const { user } = renderApp({ route: '/deals' });
    const toggle = await screen.findByRole('button', { name: 'Menyuni ochish' });
    await user.click(toggle);

    const panel = screen.getByRole('dialog', { name: 'Asosiy menyu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(panel).toHaveAttribute('aria-modal', 'true');
    expect(within(panel).getByRole('link', { name: 'Savdo' })).toHaveTextContent(/^Savdo$/);
    await waitFor(() =>
      expect(within(panel).getByRole('link', { name: /^Suhbatlar/ })).toHaveTextContent(
        'Suhbatlar7',
      ),
    );
    expect(within(panel).getByRole('link', { name: 'Savdo' })).toHaveFocus(); // joriy sahifa
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.querySelector('.shell__main')).toHaveAttribute('inert');

    // Tab panel ichida aylanadi: oxirgi punktdan keyin — birinchisiga.
    const focusables = panel.querySelectorAll<HTMLElement>('a[href], button');
    focusables[focusables.length - 1]?.focus();
    await user.tab();
    expect(focusables[0]).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Asosiy menyu' })).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.querySelector('.shell__main')).not.toHaveAttribute('inert');
  });

  it('telefon paneli: fon bosilganda va yopish tugmasida yopiladi', async () => {
    setViewportWidth(400);
    const { user } = renderApp({ route: '/deals' });
    const toggle = await screen.findByRole('button', { name: 'Menyuni ochish' });
    await user.click(toggle);
    const backdrop = document.querySelector<HTMLElement>('.shell__backdrop');
    expect(backdrop).not.toBeNull();
    await user.click(backdrop!);
    expect(screen.queryByRole('dialog', { name: 'Asosiy menyu' })).not.toBeInTheDocument();
    expect(document.querySelector('.shell__backdrop')).toBeNull();

    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Menyuni yopish' }));
    expect(screen.queryByRole('dialog', { name: 'Asosiy menyu' })).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it('telefon paneli: marshrut almashganda yopiladi (punkt bosilsa ham, tashqi navigatsiyada ham)', async () => {
    setViewportWidth(400);
    const { user, router } = renderApp({ route: '/deals' });
    const toggle = await screen.findByRole('button', { name: 'Menyuni ochish' });
    await user.click(toggle);
    await user.click(
      within(screen.getByRole('dialog', { name: 'Asosiy menyu' })).getByRole('link', {
        name: 'Mijozlar',
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/clients'));
    expect(screen.queryByRole('dialog', { name: 'Asosiy menyu' })).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    // Joriy sahifa punktining o'zi bosilsa ham (yo'l o'zgarmaydi) yopiladi.
    await user.click(toggle);
    await user.click(
      within(screen.getByRole('dialog', { name: 'Asosiy menyu' })).getByRole('link', {
        name: 'Mijozlar',
      }),
    );
    expect(screen.queryByRole('dialog', { name: 'Asosiy menyu' })).not.toBeInTheDocument();

    // Brauzer «orqaga» / dasturiy navigatsiya.
    await user.click(toggle);
    await act(() => router.navigate('/tasks'));
    expect(screen.queryByRole('dialog', { name: 'Asosiy menyu' })).not.toBeInTheDocument();
    expect(document.documentElement.style.overflow).toBe('');
  });

  it('telefonda qidiruv tugma bilan ochiladi; Esc yopadi va fokus tugmaga', async () => {
    setViewportWidth(400);
    const { user } = renderApp({ route: '/deals' });
    const toggle = await screen.findByRole('button', { name: 'Qidiruv' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('searchbox', { name: 'Qidiruv' })).not.toBeInTheDocument();
    await user.click(toggle);
    const search = await screen.findByRole('searchbox', { name: 'Qidiruv' });
    await waitFor(() => expect(search).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('searchbox', { name: 'Qidiruv' })).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
    // Ctrl+K telefonda ham maydonni ochadi.
    await user.keyboard('{Control>}k{/Control}');
    await waitFor(() => expect(screen.getByRole('searchbox', { name: 'Qidiruv' })).toHaveFocus());
  });

  it("kompyuter kengligida panel tugmasi yo'q, menyu ustun", async () => {
    renderApp({ route: '/deals' });
    expect(await screen.findByRole('link', { name: 'Savdo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Menyuni ochish' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Asosiy menyu' })).not.toBeInTheDocument();
  });

  it("breadcrumb: guruh va sahifa nomi bir xil bo'lsa takrorlanmaydi («Savdo › Savdo» emas)", async () => {
    renderApp({ route: '/deals' });
    const crumbs = await screen.findByRole('navigation', { name: 'Joylashuv' });
    expect(crumbs).toHaveTextContent(/^Savdo · Dona savdo$/);
  });

  it('breadcrumb: ichki sozlama sahifasida «Boshqaruv › Sozlamalar › bo`lim»', async () => {
    renderApp({ route: '/settings/company', user: makeAdmin() });
    const crumbs = await screen.findByRole('navigation', { name: 'Joylashuv' });
    await waitFor(() =>
      expect(crumbs).toHaveTextContent(/^Boshqaruv › Sozlamalar › Kompaniya · Dona savdo$/),
    );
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
