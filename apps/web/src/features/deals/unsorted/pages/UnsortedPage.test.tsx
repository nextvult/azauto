import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { uuid } from '@/lib/uuid';
import { API, apiErrorOf, delay, http, HttpResponse, server, triggerIntersection } from '@/test';
import { renderRoutes, renderWithProviders } from '@/test/renderWithProviders';
import type { DealCard } from '../types';
import { makeUnsortedCard } from '../testing/factories';
import { unsortedListHandler } from '../testing/handlers';
import { unsortedRoutes } from '../routes';
import UnsortedPage from './UnsortedPage';

const ROUTE = '/deals/unsorted';
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

const ALIBEK = { id: uuid(), name: 'Alibek Karimov', role: 'OPERATOR', isActive: true };
const DILYA = { id: uuid(), name: 'Dilya Saidova', role: 'WHOLESALE_MANAGER', isActive: true };

function setup(cards: DealCard[], permissions: string[] = []) {
  let current = cards;
  const list = unsortedListHandler(() => current);
  server.use(list.handler);
  const view = renderWithProviders(<UnsortedPage />, {
    route: ROUTE,
    path: ROUTE,
    permissions: permissions as never,
  });
  return {
    ...view,
    seen: list.seen,
    setCards: (next: DealCard[]) => {
      current = next;
    },
  };
}

describe('UnsortedPage', () => {
  it("F.8.6: ro'yxat — mijoz, kanal, oxirgi xabar, kutish vaqti va «Qabul qilish»", async () => {
    const card = makeUnsortedCard({
      clientName: 'Sardor Ergashev',
      channel: 'INSTAGRAM',
      lastInboundText: 'Nexia uchun kolodka bormi?',
      lastActivityAt: minutesAgo(5),
      lastInboundAt: minutesAgo(5),
      needsReply: true,
    });
    const { seen } = setup([card]);

    const row = (await screen.findByText('Sardor Ergashev')).closest('li')!;
    expect(within(row).getByText('Instagram')).toBeInTheDocument();
    expect(within(row).getByText('Nexia uchun kolodka bormi?')).toBeInTheDocument();
    expect(within(row).getByTitle('Kutmoqda: 5 daq')).toHaveTextContent('· 5 daq');
    expect(within(row).getByText('Javob kutmoqda')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: /qabul qilish/ })).toBeEnabled();
    expect(seen[0]!.searchParams.get('limit')).toBe('50');
    expect(seen[0]!.searchParams.get('cursor')).toBeNull();
    // ruxsatsiz: tanlash katagi ham, «Xodimga berish…» ham yo'q
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it("F.8.6: matnsiz va noma'lum kanalli qator xavfsiz chiziladi", async () => {
    setup([
      makeUnsortedCard({
        clientName: 'Bekzod',
        lastInboundText: null,
        lastInboundAt: null,
        channel: 'VIBER',
        needsReply: false,
        lastActivityAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    ]);
    const row = (await screen.findByText('Bekzod')).closest('li')!;
    expect(within(row).getByText("Xabar yo'q")).toBeInTheDocument();
    expect(within(row).getByText('VIBER')).toBeInTheDocument();
    expect(within(row).getByTitle('Kutmoqda: hozirgina')).toBeInTheDocument();
    expect(within(row).queryByText('Javob kutmoqda')).not.toBeInTheDocument();
  });

  it('F.5.4: keyingi sahifa nextCursor bilan olinadi (tugma va sentinel)', async () => {
    const cards = Array.from({ length: 3 }, () => makeUnsortedCard());
    // Sahifa hajmi 50: bo'laklash uchun handler limitni 1 ga tushiradi.
    const seen: URL[] = [];
    server.use(
      http.get(`${API}/deals/unsorted`, ({ request }) => {
        const url = new URL(request.url);
        seen.push(url);
        const start = Number(url.searchParams.get('cursor') ?? 0);
        return HttpResponse.json({
          items: [cards[start]],
          nextCursor: start + 1 < cards.length ? String(start + 1) : null,
        });
      }),
    );
    const { user } = renderWithProviders(<UnsortedPage />, { route: ROUTE, path: ROUTE });

    expect(await screen.findByText(cards[0]!.clientName)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    expect(await screen.findByText(cards[1]!.clientName)).toBeInTheDocument();
    expect(seen[1]!.searchParams.get('cursor')).toBe('1');

    triggerIntersection(screen.getByRole('button', { name: 'Yana yuklash' }).parentElement!, true);
    expect(await screen.findByText(cards[2]!.clientName)).toBeInTheDocument();
    expect(seen[2]!.searchParams.get('cursor')).toBe('2');
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
  });

  it("F.8.6: bo'sh holat", async () => {
    setup([]);
    expect(await screen.findByText("Yangi murojaat yo'q")).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('F.10: birinchi yuklash xatosi — xato matni va «Qayta urinish»', async () => {
    let fail = true;
    const card = makeUnsortedCard({ clientName: 'Qayta mijoz' });
    server.use(
      http.get(`${API}/deals/unsorted`, () =>
        fail ? apiErrorOf('INTERNAL') : HttpResponse.json({ items: [card], nextCursor: null }),
      ),
    );
    const { user } = renderWithProviders(<UnsortedPage />, { route: ROUTE, path: ROUTE });
    const alert = await screen.findByRole('alert');
    expect(alert).toBeInTheDocument();
    fail = false;
    await user.click(within(alert).getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByText('Qayta mijoz')).toBeInTheDocument();
  });

  it("F.8.6: qabul qilish — tugma band, so'rov ketadi, qator yo'qoladi, toast", async () => {
    const a = makeUnsortedCard({ clientName: 'Birinchi' });
    const b = makeUnsortedCard({ clientName: 'Ikkinchi' });
    const { user, setCards } = setup([a, b]);
    let called = 0;
    server.use(
      http.post(`${API}/deals/${a.dealId}/accept`, async () => {
        called += 1;
        setCards([b]); // server: endi navbatda faqat ikkinchisi
        await delay(30);
        return HttpResponse.json({ id: a.dealId, clientId: a.clientId, version: 2 });
      }),
    );

    await screen.findByText('Birinchi');
    const button = screen.getByRole('button', { name: 'Birinchi murojaatini qabul qilish' });
    await user.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    // ikkinchi qator tugmasi band emas
    expect(screen.getByRole('button', { name: 'Ikkinchi murojaatini qabul qilish' })).toBeEnabled();

    await waitFor(() => expect(screen.queryByText('Birinchi')).not.toBeInTheDocument());
    expect(called).toBe(1);
    expect(screen.getByText('Ikkinchi')).toBeInTheDocument();
    expect(
      await screen.findByText('Murojaat qabul qilindi: mijoz sizga biriktirildi.'),
    ).toBeInTheDocument();
  });

  it("F.5.5: DEAL_ALREADY_TAKEN — «Mijozni X oldi» toasti, qator yo'qoladi, ro'yxat yangilanadi", async () => {
    const a = makeUnsortedCard({ clientName: 'Olingan' });
    const b = makeUnsortedCard({ clientName: 'Qolgan' });
    const { user, setCards, seen } = setup([a, b]);
    server.use(
      http.post(`${API}/deals/${a.dealId}/accept`, () => {
        setCards([b]);
        return apiErrorOf('DEAL_ALREADY_TAKEN', { ownerId: uuid(), ownerName: 'Dilya Saidova' });
      }),
    );

    await screen.findByText('Olingan');
    await user.click(screen.getByRole('button', { name: 'Olingan murojaatini qabul qilish' }));

    expect(await screen.findByText('Mijozni Dilya Saidova oldi.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Olingan')).not.toBeInTheDocument());
    expect(screen.getByText('Qolgan')).toBeInTheDocument();
    // ro'yxat serverdan qayta olingan
    await waitFor(() => expect(seen.length).toBeGreaterThan(1));
  });

  it('F.5.5: boshqa xato — qator joyida qoladi, toast, tugma qayta bosiladigan', async () => {
    const a = makeUnsortedCard({ clientName: 'Xato mijoz' });
    const { user } = setup([a]);
    server.use(http.post(`${API}/deals/${a.dealId}/accept`, () => apiErrorOf('FORBIDDEN')));

    await screen.findByText('Xato mijoz');
    const button = screen.getByRole('button', { name: 'Xato mijoz murojaatini qabul qilish' });
    await user.click(button);

    expect(await screen.findByText("Ruxsat yo'q.")).toBeInTheDocument();
    expect(screen.getByText('Xato mijoz')).toBeInTheDocument();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it("F.8.6: tayinlash faqat clients.assign ruxsatida ko'rinadi", async () => {
    setup([makeUnsortedCard({ clientName: 'Ruxsatsiz' })], ['users.readBasic']);
    await screen.findByText('Ruxsatsiz');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xodimga berish/ })).not.toBeInTheDocument();
  });

  it('F.8.6: tayinlash — tanlash, validatsiya, POST /clients/assign, tanlov tozalanadi', async () => {
    const a = makeUnsortedCard({ clientName: 'Tanlangan 1' });
    const b = makeUnsortedCard({ clientName: 'Tanlangan 2' });
    const c = makeUnsortedCard({ clientName: 'Tanlanmagan' });
    const { user, seen } = setup([a, b, c], ['clients.assign', 'users.readBasic']);
    let body: unknown;
    server.use(
      http.get(`${API}/users`, () =>
        HttpResponse.json({ items: [ALIBEK, DILYA], nextCursor: null }),
      ),
      http.post(`${API}/clients/assign`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ updated: 2 });
      }),
    );

    await screen.findByText('Tanlangan 1');
    expect(screen.queryByRole('button', { name: /Xodimga berish/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Tanlangan 1 qatorini tanlash' }));
    await user.click(screen.getByRole('checkbox', { name: 'Tanlangan 2 qatorini tanlash' }));
    expect(screen.getByText('Tanlangan: 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Xodimga berish/ }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Tanlangan mijozlar: 2')).toBeInTheDocument();
    // `GET /users` faol xodimlar bilan
    const select = await within(dialog).findByLabelText(/Xodim/);
    expect(
      await within(dialog).findByRole('option', { name: 'Dilya Saidova — Optom menejer' }),
    ).toBeInTheDocument();

    // validatsiya: xodim ham, sabab ham yo'q
    await user.click(within(dialog).getByRole('button', { name: 'Biriktirish' }));
    expect(await within(dialog).findByText('Xodimni tanlang.')).toBeInTheDocument();
    expect(within(dialog).getByText('Sababni yozing (1–500 belgi).')).toBeInTheDocument();
    expect(body).toBeUndefined();

    await user.selectOptions(select, DILYA.id);
    await user.type(within(dialog).getByLabelText(/Sabab/), 'Optom mijoz');
    await user.click(within(dialog).getByRole('button', { name: 'Biriktirish' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(body).toEqual({
      clientIds: [a.clientId, b.clientId],
      ownerId: DILYA.id,
      reason: 'Optom mijoz',
    });
    expect(await screen.findByText('Biriktirildi: 2 ta mijoz.')).toBeInTheDocument();
    // tanlov tozalandi, ro'yxat yangilandi
    expect(screen.queryByText('Tanlangan: 2')).not.toBeInTheDocument();
    await waitFor(() => expect(seen.length).toBeGreaterThan(1));
  });

  it("F.8.6: tayinlash server xatosi oynada qoladi, kiritilgan sabab yo'qolmaydi", async () => {
    const a = makeUnsortedCard({ clientName: 'Mijoz X' });
    const { user } = setup([a], ['clients.assign', 'users.readBasic']);
    server.use(
      http.get(`${API}/users`, () => HttpResponse.json({ items: [ALIBEK], nextCursor: null })),
      http.post(`${API}/clients/assign`, () =>
        apiErrorOf('CLIENT_OWNER_INVALID', { ownerId: ALIBEK.id }),
      ),
    );

    await screen.findByText('Mijoz X');
    await user.click(screen.getByRole('checkbox', { name: 'Hammasini tanlash' }));
    await user.click(screen.getByRole('button', { name: /Xodimga berish/ }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: /Alibek Karimov/ });
    await user.selectOptions(within(dialog).getByLabelText(/Xodim/), ALIBEK.id);
    await user.type(within(dialog).getByLabelText(/Sabab/), 'Sinov');
    await user.click(within(dialog).getByRole('button', { name: 'Biriktirish' }));

    expect(await within(dialog).findByText("Mas'ul xodim noto'g'ri.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Sabab/)).toHaveValue('Sinov');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it("F.8.6: xodimlar ro'yxati yuklanmasa oynada xato va «Qayta urinish»", async () => {
    const a = makeUnsortedCard({ clientName: 'Mijoz Y' });
    const { user } = setup([a], ['clients.assign']);
    server.use(http.get(`${API}/users`, () => apiErrorOf('FORBIDDEN')));

    await screen.findByText('Mijoz Y');
    await user.click(screen.getByRole('checkbox', { name: 'Hammasini tanlash' }));
    await user.click(screen.getByRole('button', { name: /Xodimga berish/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText("Ruxsat yo'q.")).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Biriktirish' })).toBeDisabled();
  });

  it("F.8.6: sarlavha yonida «Doska | Yangi kelganlar» o'tishi (havola)", async () => {
    server.use(unsortedListHandler(() => []).handler);
    const { user, router } = renderRoutes(
      [...unsortedRoutes.map((r) => ({ ...r })), { path: 'deals', element: <p>Doska sahifasi</p> }],
      { route: ROUTE },
    );
    const nav = await screen.findByRole('navigation', { name: "Savdo ko'rinishi" });
    expect(within(nav).getByRole('link', { name: 'Yangi kelganlar' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await user.click(within(nav).getByRole('link', { name: 'Doska' }));
    expect(await screen.findByText('Doska sahifasi')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/deals');
  });
});
