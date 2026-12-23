/**
 * Birlashtirish (F1–F6): feature sahifalari haqiqiy ilova jadvalida (`router.tsx`), Shell, menyu,
 * guard'lar va feature'lararo slotlar (`featureWiring.tsx`) bilan ishlaydi.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FEATURE_WIRING } from '@/app/featureWiring';
import { makeCard } from '@/features/clients/card/testing/factories';
import { createCardHandlers, createCardStore } from '@/features/clients/card/testing/handlers';
import { CLIENT_ID, makeDetail, setupChat } from '@/features/conversations/chat/testing/fixtures';
import { makeConversation } from '@/features/conversations/testing/factories';
import {
  conversationCountsHandler,
  conversationsListHandler,
} from '@/features/conversations/testing/handlers';
import { makeBoard, makeDealCard, makeStageColumn } from '@/features/deals/testing/factories';
import { registerDealsRealtime } from '@/features/deals/realtime';
import { mockBoard, setupStages } from '@/features/deals/testing/handlers';
import {
  API,
  createBadgesHandlers,
  createUnsortedCountHandlers,
  http,
  HttpResponse,
  makeAdmin,
  makeUser,
  server,
} from '@/test';
import { renderApp } from '@/test/renderWithProviders';

let offs: Array<() => void> = [];

/** Ilovadagidek slotlar ulanadi (`providers.tsx` kirgan sessiyada qiladi). */
async function wireFeatures(): Promise<void> {
  offs = await Promise.all(FEATURE_WIRING.map((load) => load()));
}

afterEach(() => {
  for (const off of offs.splice(0)) off();
});

const menu = () => screen.findByRole('navigation', { name: 'Asosiy menyu' });

describe('Sozlamalar (F.8.1) ilova ichida', () => {
  it("admin: menyudan /settings → chap bo'limlar + birinchi bo'lim (maket) → «Xodimlar» layout ichida", async () => {
    server.use(http.get(`${API}/users`, () => HttpResponse.json({ items: [], nextCursor: null })));
    const { user, router } = renderApp({ route: '/deals', user: makeAdmin() });

    await user.click(within(await menu()).getByRole('link', { name: 'Sozlamalar' }));
    // Maketda alohida bosh sahifa yo'q: kompyuterda birinchi ruxsatli bo'lim ochiladi (replace)
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/pipeline'));
    // Sahifa sarlavhasi yagona — TopBar'da (`<h1>`).
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1));
    const nav = within(screen.getByRole('navigation', { name: "Sozlamalar bo'limlari" }));
    const sales = nav.getByRole('group', { name: 'Savdo' });
    expect(
      within(sales)
        .getAllByRole('link')
        .map((a) => a.getAttribute('href')),
    ).toEqual([
      '/settings/pipeline',
      '/settings/distribution',
      '/settings/lead-sources',
      '/settings/templates',
      '/settings/auto-messages',
      '/settings/reminders',
      '/settings/shop',
    ]);
    // Kompyuterda «Orqaga» yo'q — chap menyu bor (maket)
    expect(screen.queryByRole('link', { name: 'Orqaga' })).not.toBeInTheDocument();

    const team = nav.getByRole('group', { name: 'Jamoa va mijozlar' });
    await user.click(within(team).getByRole('link', { name: 'Xodimlar va loginlar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/users'));

    // Layout joyida; sahifa `h1` i yagona (TopBar, maket: ichki sahifada ota nomi «Sozlamalar»),
    // bo'lim nomi yo'lda va main ichida bitta `h2` (maket).
    expect(screen.getByRole('navigation', { name: "Sozlamalar bo'limlari" })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sozlamalar' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('navigation', { name: 'Joylashuv' })).toHaveTextContent(
        /^Sozlamalar › Xodimlar va loginlar$/,
      ),
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      within(screen.getByRole('main')).queryAllByRole('heading', {
        level: 2,
        name: /Xodimlar va loginlar/,
      }),
    ).toHaveLength(0);
    // «Orqaga» tarixda /settings ga qaytmaydi (replace): bo'lim tarixda bir marta
    void router.navigate(-1);
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/pipeline'));
  });

  it("ruxsatsiz xodim menyuda «Sozlamalar» ni ko'rmaydi, havola orqali — «Ruxsat yo'q»", async () => {
    renderApp({ route: '/settings/users', user: makeUser({ permissions: [] }) });
    expect(
      await screen.findByRole('heading', { level: 2, name: "Ruxsat yo'q" }),
    ).toBeInTheDocument();
    const nav = await menu();
    expect(within(nav).queryByRole('link', { name: 'Sozlamalar' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Savdo' })).toBeInTheDocument();
  });

  it('menyuda «Yangi kelganlar» alohida punkt emas (maket: Savdo sahifasidagi tab)', async () => {
    renderApp({ route: '/settings', user: makeAdmin() });
    const links = within(await menu())
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(links).not.toContain('/deals/unsorted');
    expect(links).toContain('/deals');
    expect(links).toContain('/settings');
  });
});

describe('Kirish va akkaunt', () => {
  it('/login haqiqiy formani ko`rsatadi', async () => {
    renderApp({ route: '/login', user: null });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Tizimga kirish' }),
    ).toBeInTheDocument();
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

describe('Menyu (manba 3.1) va yuqori panel', () => {
  it("hamma ulangan bo'lim maket guruhlarida; «Sozlamalar» — oxirida", async () => {
    renderApp({ route: '/settings', user: makeAdmin() });
    const links = within(await menu())
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    // Maket `.menyu`: Asosiy, Savdo, Boshqaruv — aynan shu tartibda.
    expect(links).toEqual([
      '/',
      '/inbox',
      '/tasks',
      '/clients',
      '/deals',
      '/orders',
      '/payments',
      '/products',
      '/staff',
      '/analytics',
      '/settings',
    ]);
  });

  it("sanoqlar `GET /badges` dan: Vazifalar (muddati o'tgan) va Suhbatlar (99+)", async () => {
    server.use(...createBadgesHandlers({ tasksOverdue: 3, conversationsUnread: 120 }));
    renderApp({ route: '/settings', user: makeAdmin() });
    const nav = within(await menu());
    await waitFor(() =>
      expect(nav.getByRole('link', { name: /Vazifalar/ })).toHaveTextContent('3'),
    );
    expect(nav.getByRole('link', { name: /Suhbatlar/ })).toHaveTextContent('99+');
    expect(nav.getByRole('link', { name: /Mijozlar/ })).not.toHaveTextContent(/\d/);
  });

  it('«Yangi kelganlar» soni Savdo punktida (`unsortedCount`), `deal.accepted` da −1', async () => {
    server.use(...createUnsortedCountHandlers(7));
    offs.push(registerDealsRealtime());
    const { socket } = renderApp({ route: '/settings', user: makeAdmin() });
    const nav = within(await menu());
    const link = () => nav.getByRole('link', { name: /^Savdo/ });
    await waitFor(() => expect(link()).toHaveTextContent('7'));
    // Qayta so'ralganda server endi 6 qaytaradi; hodisa darhol −1 qiladi.
    server.use(...createUnsortedCountHandlers(6));
    socket.serverEmit('deal.accepted', {
      dealId: 'd',
      clientId: 'c',
      userId: 'u',
      segment: 'RETAIL',
    });
    await waitFor(() => expect(link()).toHaveTextContent('6'));
  });

  it("bildirishnoma qo'ng'irog'i TopBar'da (o'qilmaganlar soni bilan)", async () => {
    server.use(...createBadgesHandlers({ notificationsUnread: 2 }));
    renderApp({ route: '/settings', user: makeAdmin() });
    await menu();
    const topbar = within(document.querySelector('.topbar') as HTMLElement);
    expect(
      await topbar.findByRole('button', { name: "Bildirishnomalar: 2 ta o'qilmagan" }),
    ).toBeInTheDocument();
  });

  it("«Yangi kelganlar» ochiq bo'lsa menyuda «Savdo» faol (u Savdo sahifasining tabi)", async () => {
    server.use(
      http.get(`${API}/deals/unsorted`, () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    renderApp({ route: '/deals/unsorted' });
    const nav = within(await menu());
    await waitFor(() =>
      expect(nav.getByRole('link', { name: /^Savdo/ })).toHaveAttribute('aria-current', 'page'),
    );
    expect(nav.queryByRole('link', { name: /Yangi kelganlar/ })).not.toBeInTheDocument();
  });
});

describe("Feature'lararo ulanish (featureWiring)", () => {
  it('/deals haqiqiy doska → kartochkadan mijoz kartasi: chat va vazifalar slotlari', async () => {
    await wireFeatures();
    const [stage] = setupStages(['Yangi']);
    const card = makeDealCard({
      clientId: CLIENT_ID,
      clientName: 'Ali Valiyev',
      primaryTask: { dueAt: new Date(Date.now() + 3_600_000).toISOString(), isOverdue: false },
    });
    const store = createCardStore({ card: makeCard({ id: CLIENT_ID, name: 'Ali Valiyev' }) });
    server.use(
      ...createCardHandlers(store),
      http.get(`${API}/clients/:id/tasks`, () =>
        HttpResponse.json({ primaryTask: null, open: [], recentDone: [] }),
      ),
    );
    // Doska handler'i oxirida: karta handler'idagi `GET /deals/:id` `/deals/board` ni ushlamasin.
    mockBoard(makeBoard([makeStageColumn(stage!.id, [card])]));
    setupChat({ detail: makeDetail() });

    const { user, router } = renderApp({ route: '/deals' });
    const column = await screen.findByRole('region', { name: 'Yangi' });
    // Doska kartochkasidagi «asosiy vazifa» — vazifalar modulidan (slot).
    expect(
      await within(column).findByRole('button', { name: /^Asosiy vazifa:/ }),
    ).toBeInTheDocument();

    await user.click(within(column).getByRole('link', { name: 'Ali Valiyev' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/clients/${CLIENT_ID}`));
    const clientsLink = within(await menu()).getByRole('link', { name: 'Mijozlar' });
    // Menyu faolligi navigatsiya kadridan keyin (o'tish `startTransition` da) — kutiladi.
    await waitFor(() => expect(clientsLink).toHaveAttribute('aria-current', 'page'));
    // Vazifa qatori (vazifa yo'q — «Vazifa qo'yish») va chat (kartada o'ziga havolasiz).
    // Beqarorlik sababi: region `GET /clients/:id/tasks` javobidan OLDIN chiziladi va karta yuklanishi
    // davomida (lazy slot moduli + karta so'rovi) bir marta QAYTA o'rnatiladi — topilgan element
    // eski daraxtda qolib ketardi (yuklangan to'plamda tez-tez). Shuning uchun har urinishda qayta so'raladi.
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Mijoz vazifalari' })).getByRole('button', {
          name: "Vazifa yo'q — Vazifa qo'yish",
        }),
      ).toBeInTheDocument(),
    );
    await waitFor(() => expect(document.querySelector('[data-slot="chat"] .chat')).not.toBeNull());
    const chat = within(document.querySelector('[data-slot="chat"]') as HTMLElement);
    expect(chat.getByRole('region', { name: 'Ali Valiyev bilan suhbat' })).toBeInTheDocument();
    expect(chat.queryByTitle('Mijoz kartasi')).not.toBeInTheDocument();
  });

  it("/inbox/:id chatni ochadi (ro'yxat yonida)", async () => {
    await wireFeatures();
    server.use(
      conversationsListHandler([[makeConversation({ clientId: CLIENT_ID, name: 'Ali Valiyev' })]])
        .handler,
      conversationCountsHandler().handler,
    );
    setupChat({ detail: makeDetail() });
    renderApp({ route: `/inbox/${CLIENT_ID}` });
    expect(await screen.findByRole('heading', { level: 1, name: 'Suhbatlar' })).toBeInTheDocument();
    // Chat sarlavhasida mijoz ismi — karta havolasi (maket).
    const card = await screen.findByTitle('Mijoz kartasi');
    expect(card.tagName).toBe('A');
    expect(card).toHaveAttribute('href', `/clients/${CLIENT_ID}`);
  });
});
