import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { API, HttpResponse, apiError, http, makeAdmin, makeCompanySettings, server } from '@/test';
import { registerClientCardRealtime } from './realtime';
import { registerClientCardSlot } from './slotRegistry';
import { makeCard, makeCardDeal } from './testing/factories';
import { nameInput, renderCard } from './testing/render';

const regions = makeCompanySettings()['clients.regions'] ?? [];

let unregister: (() => void) | null = null;
afterEach(() => {
  unregister?.();
  unregister = null;
});

describe("F.8.3 holatlar: topilmadi / ruxsat yo'q / boshqa bo'lim (F.9.5.3)", () => {
  it("404 — «Mijoz topilmadi» va ro'yxatga havola", async () => {
    renderCard({ route: '/clients/00000000-0000-4000-8000-000000000000' });
    expect(await screen.findByText('Mijoz topilmadi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: "Mijozlar ro'yxatiga" })).toHaveAttribute(
      'href',
      '/clients',
    );
  });

  it("404 — segment almashtira oladigan admin boshqa bo'limda qidira oladi", async () => {
    const card = makeCard({ segment: 'WHOLESALE' });
    const { user } = renderCard({ store: { card }, user: makeAdmin(), segment: 'RETAIL' });
    // Admin RETAIL da: karta keshda bor, lekin boshqa bo'limniki.
    expect(await screen.findByText("Bu mijoz Optom bo'limida")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "Optom bo'limiga o'tish" }));
    expect(await nameInput()).toHaveValue(card.name);
  });

  it("boshqa bo'lim kartasi oddiy xodimga ochilmaydi (almashtirish tugmasi yo'q)", async () => {
    renderCard({ store: { card: makeCard({ segment: 'WHOLESALE' }) } });
    expect(await screen.findByText("Bu mijoz Optom bo'limida")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /bo'limiga o'tish/ })).not.toBeInTheDocument();
  });

  it("404 holatida admin uchun «boshqa bo'limda qidirish»", async () => {
    renderCard({
      route: '/clients/00000000-0000-4000-8000-000000000000',
      user: makeAdmin(),
      segment: 'RETAIL',
    });
    expect(
      await screen.findByRole('button', { name: "Optom bo'limida qidirish" }),
    ).toBeInTheDocument();
  });

  it('buzuq id (400 VALIDATION_ERROR) — «Mijoz topilmadi»', async () => {
    renderCard({
      route: '/clients/not-a-uuid',
      handlers: [http.get(`${API}/clients/:id`, () => apiError(400, 'VALIDATION_ERROR'))],
    });
    expect(await screen.findByText('Mijoz topilmadi')).toBeInTheDocument();
  });

  it("404 → «Optom bo'limida qidirish» bosilsa karta o'sha bo'limdan qayta so'raladi va ochiladi", async () => {
    const card = makeCard({ segment: 'WHOLESALE', name: 'Optom Ali' });
    const { user } = renderCard({
      route: `/clients/${card.id}`,
      user: makeAdmin(),
      segment: 'RETAIL',
      handlers: [
        http.get(`${API}/clients/:id`, ({ request }) =>
          request.headers.get('X-Segment') === 'WHOLESALE'
            ? HttpResponse.json(card)
            : apiError(404, 'NOT_FOUND'),
        ),
      ],
    });
    await user.click(await screen.findByRole('button', { name: "Optom bo'limida qidirish" }));
    expect(await nameInput()).toHaveValue('Optom Ali');
  });

  it("403 — «ruxsatingiz yo'q»", async () => {
    renderCard({ handlers: [http.get(`${API}/clients/:id`, () => apiError(403, 'FORBIDDEN'))] });
    expect(await screen.findByText("Bu kartani ko'rishga ruxsatingiz yo'q")).toBeInTheDocument();
  });

  it('500 — xato va «Qayta urinish» bilan qayta yuklanadi', async () => {
    let fail = true;
    const { user } = renderCard({
      handlers: [
        http.get(`${API}/clients/:id`, () => (fail ? apiError(500, 'INTERNAL') : undefined)),
      ],
    });
    const retry = await screen.findByRole('button', { name: 'Qayta urinish' });
    fail = false;
    await user.click(retry);
    expect(await nameInput()).toBeInTheDocument();
  });
});

describe('F.6.2 jonli yangilanish (realtime)', () => {
  it("F.6.2.6: avval saqlangan maydonni keyin boshqa xodim o'zgartirsa — yangi qiymat ko'rinadi (eski qoralama qaytmaydi)", async () => {
    unregister = registerClientCardRealtime();
    const { store, user, socket } = renderCard();
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, 'Meniki');
    await waitFor(() => expect(store.card.name).toBe('Meniki'), { timeout: 3000 });
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Saqlash holati' })).toHaveAttribute(
        'data-status',
        'saved',
      ),
    );
    // 6 s dan keyin (o'z aks-sadosi oynasidan tashqari) boshqa xodim ismni o'zgartirdi.
    store.card = { ...store.card, name: 'Boshqaniki', version: store.card.version + 1 };
    act(() => socket.serverEmit('client.updated', { clientId: store.card.id, fields: ['name'] }));
    await waitFor(() => expect(input).toHaveValue('Boshqaniki'), { timeout: 3000 });
  });

  it('F.6.2.6: client.updated — karta yangilanadi, tahrirlanayotgan maydon ustidan yozilmaydi', async () => {
    unregister = registerClientCardRealtime();
    const { store, user, socket } = renderCard();
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, 'Men yozyapman');
    // Boshqa xodim viloyatni o'zgartirdi.
    const region = regions[1] ?? 'X';
    store.card = { ...store.card, region, version: store.card.version + 1 };
    act(() => socket.serverEmit('client.updated', { clientId: store.card.id, fields: ['region'] }));
    await waitFor(() => expect(screen.getByLabelText('Viloyat')).toHaveValue(region), {
      timeout: 3000,
    });
    expect(input).toHaveValue('Men yozyapman');
  });

  it("F.6.2.6: tahrir paytida boshqa xodim o'zgartirsa — «Yangilash» banneri", async () => {
    const { store, user, socket } = renderCard();
    const input = await nameInput();
    // Saqlash yo'lda qolsin (javob kelmaydi), forma «dirty».
    server.use(http.patch(`${API}/clients/:id`, () => new Promise<Response>(() => undefined)));
    await user.type(input, '!');
    act(() =>
      socket.serverEmit('client.updated', {
        clientId: store.card.id,
        fields: ['telegramUsername'],
      }),
    );
    expect(await screen.findByText(/Boshqa xodim bu kartani o'zgartirdi/)).toBeInTheDocument();
  });

  it("o'z saqlashimizning aks-sadosi PATCH javobidan OLDIN kelsa ham banner chiqmaydi", async () => {
    const { store, user, socket } = renderCard();
    const input = await nameInput();
    // Haqiqiy backendda socket hodisasi PATCH javobidan oldin keladi (tranzaksiya ichida e'lon).
    server.use(http.patch(`${API}/clients/:id`, () => new Promise<Response>(() => undefined)));
    await user.type(input, '!');
    await waitFor(
      () =>
        expect(screen.getByRole('status', { name: 'Saqlash holati' })).toHaveAttribute(
          'data-status',
          'saving',
        ),
      { timeout: 3000 },
    );
    act(() => socket.serverEmit('client.updated', { clientId: store.card.id, fields: ['name'] }));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(/Boshqa xodim bu kartani o'zgartirdi/)).not.toBeInTheDocument();
  });

  it("client.segment_moved — «boshqa bo'limga o'tkazildi»", async () => {
    const { store, socket } = renderCard();
    await nameInput();
    act(() =>
      socket.serverEmit('client.segment_moved', {
        clientId: store.card.id,
        from: 'RETAIL',
        to: 'WHOLESALE',
        ownerId: null,
      }),
    );
    expect(await screen.findByText("Mijoz Optom bo'limiga o'tkazildi")).toBeInTheDocument();
  });

  it('client.trashed / restored — savat holati va qaytish', async () => {
    const { store, socket } = renderCard();
    await nameInput();
    act(() => socket.serverEmit('client.trashed', { clientIds: [store.card.id] }));
    expect(await screen.findByText('Mijoz savatga yuborildi')).toBeInTheDocument();
    act(() => socket.serverEmit('client.restored', { clientIds: [store.card.id] }));
    expect(await nameInput()).toBeInTheDocument();
  });

  it('client.merged — ikkinchi karta asosiysiga almashadi', async () => {
    unregister = registerClientCardRealtime();
    const { store, socket, router } = renderCard();
    await nameInput();
    const primaryId = '11111111-2222-4333-8444-555555555555';
    act(() => socket.serverEmit('client.merged', { primaryId, secondaryId: store.card.id }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/clients/${primaryId}`));
  });

  it("deal.* hodisasi — karta qayta so'raladi", async () => {
    unregister = registerClientCardRealtime();
    const { store, socket } = renderCard();
    await nameInput();
    const before = store.calls.filter((c) => c.method === 'GET').length;
    store.card = { ...store.card, name: 'Yangilandi' };
    act(() =>
      socket.serverEmit('deal.created', {
        dealId: 'd',
        clientId: store.card.id,
        status: 'OPEN',
      }),
    );
    await waitFor(
      () => expect(screen.getByRole('heading', { name: 'Yangilandi' })).toBeInTheDocument(),
      {
        timeout: 3000,
      },
    );
    expect(store.calls.filter((c) => c.method === 'GET').length).toBeGreaterThan(before);
  });
});

describe('Manba 6.3 murojaat bloki (1.7) — optimistic emas (F.5.5)', () => {
  function withDeal(over: Parameters<typeof makeCardDeal>[0] = {}) {
    const card = makeCard();
    card.activeDeal = makeCardDeal({ clientId: card.id, number: 7, version: 4, ...over });
    return card;
  }

  it('bosqich tanlanadi — PATCH /deals/:id/stage {stageId, version}', async () => {
    const card = withDeal();
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    const select = await screen.findByLabelText('Bosqich');
    const option = (await within(select).findAllByRole('option', { name: /Bosqich/ }))[0]!;
    await user.selectOptions(select, option);
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.endsWith('/stage'))?.body).toEqual({
        stageId: (option as HTMLOptionElement).value,
        version: 4,
      }),
    );
  });

  it('«Sotildi» — oyna, summa ixtiyoriy; POST /deals/:id/win', async () => {
    const card = withDeal();
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.selectOptions(await screen.findByLabelText('Bosqich'), 'Sotildi');
    const dialog = screen.getByRole('dialog', { name: 'Murojaat sotildi' });
    await user.type(within(dialog).getByLabelText('Sotuv summasi'), 'abc');
    await user.click(within(dialog).getByRole('button', { name: 'Sotildi' }));
    expect(within(dialog).getByText("Summani to'g'ri kiriting")).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Sotuv summasi'));
    await user.type(within(dialog).getByLabelText('Sotuv summasi'), '250000');
    await user.click(within(dialog).getByRole('button', { name: 'Sotildi' }));
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.endsWith('/win'))?.body).toEqual({
        version: 4,
        amount: '250000',
      }),
    );
    expect(await screen.findByText("Faol murojaat yo'q")).toBeInTheDocument();
  });

  it("«Sotilmadi» — sabab majburiy; «Boshqa sabab» izoh talab qiladi; «Tovar yo'q» — tovar matni", async () => {
    const card = withDeal();
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.selectOptions(await screen.findByLabelText('Bosqich'), 'Sotilmadi');
    const dialog = screen.getByRole('dialog', { name: 'Murojaat sotilmadi' });
    await user.click(within(dialog).getByRole('button', { name: 'Sotilmadi' }));
    expect(within(dialog).getByText('Majburiy maydon')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText(/Sabab/), 'OUT_OF_STOCK');
    await user.click(within(dialog).getByRole('button', { name: 'Sotilmadi' }));
    expect(within(dialog).getByText('Majburiy maydon')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Qaysi tovar kerak edi/), 'Kapot');
    await user.click(within(dialog).getByRole('button', { name: 'Sotilmadi' }));
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.endsWith('/lose'))?.body).toEqual({
        reasonCode: 'OUT_OF_STOCK',
        version: 4,
        productText: 'Kapot',
      }),
    );
  });

  it('«Spam» — sabab bilan; keyin «Qayta ochish» (deals.reopenSpam bilan)', async () => {
    const card = withDeal();
    const { store, user } = renderCard({
      store: { card },
      permissions: ['deals.reopenSpam'],
    });
    await nameInput();
    await user.click(screen.getByRole('button', { name: 'Spam' }));
    const dialog = screen.getByRole('dialog', { name: 'Spam deb belgilash' });
    await user.selectOptions(within(dialog).getByLabelText(/Sabab/), 'WRONG_CHAT');
    await user.click(within(dialog).getByRole('button', { name: 'Spam' }));
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.endsWith('/spam'))?.body).toEqual({
        reason: 'WRONG_CHAT',
        version: 4,
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Qayta ochish' }));
    const reopen = screen.getByRole('dialog', { name: 'Murojaatni qayta ochish' });
    await user.click(within(reopen).getByRole('button', { name: 'Qayta ochish' }));
    expect(within(reopen).getByText('Majburiy maydon')).toBeInTheDocument();
    await user.type(within(reopen).getByLabelText(/Sabab/), 'Adashib belgilangan');
    await user.click(within(reopen).getByRole('button', { name: 'Qayta ochish' }));
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.endsWith('/reopen'))?.body).toEqual({
        reason: 'Adashib belgilangan',
        version: 5,
      }),
    );
  });

  it("SPAM murojaatni `deals.reopenSpam` siz qayta ochib bo'lmaydi", async () => {
    const card = withDeal({ status: 'SPAM', spamReason: 'AD_SPAM' });
    renderCard({ store: { card } });
    await nameInput();
    expect(screen.getByText('Spam', { selector: '.ui-badge' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Qayta ochish' })).not.toBeInTheDocument();
  });

  it('taqsimlanmagan: «Qabul qilish»; DEAL_ALREADY_TAKEN — kim olgani xabarda', async () => {
    const card = withDeal({ status: 'UNSORTED' });
    const { user } = renderCard({ store: { card } });
    await nameInput();
    server.use(
      http.post(`${API}/deals/:id/accept`, () =>
        apiError(409, 'DEAL_ALREADY_TAKEN', { ownerId: 'u', ownerName: 'Sardor' }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Qabul qilish' }));
    expect(await screen.findByText(/Sardor/)).toBeInTheDocument();
  });

  it("«O'qilmagan qilish» — POST mark-unread", async () => {
    const card = withDeal();
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.click(screen.getByRole('button', { name: "O'qilmagan qilish" }));
    await waitFor(() =>
      expect(store.calls.some((c) => c.path.endsWith('/mark-unread'))).toBe(true),
    );
    expect(await screen.findByText('Javob kutmoqda')).toBeInTheDocument();
  });

  it("yopilgan murojaatlar va qayta ochish (faol yo'q bo'lsa); DEAL_ACTIVE_EXISTS oynada", async () => {
    const card = makeCard();
    const lost = makeCardDeal({
      clientId: card.id,
      status: 'LOST',
      lostReasonCode: 'PRICE',
      closedAt: '2026-11-01T10:00:00.000Z',
      number: 3,
    });
    card.closedDeals = [lost];
    const { user } = renderCard({ store: { card } });
    await nameInput();
    await user.click(screen.getByText('Yopilgan murojaatlar (1)'));
    expect(screen.getByText(/Murojaat M3/)).toBeInTheDocument();
    server.use(http.post(`${API}/deals/:id/reopen`, () => apiError(409, 'DEAL_ACTIVE_EXISTS')));
    await user.click(screen.getByRole('button', { name: 'Qayta ochish' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Sabab/), 'Qaytdi');
    await user.click(within(dialog).getByRole('button', { name: 'Qayta ochish' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
  });

  it('murojaat summasi avtosaqlanadi (PATCH /deals/:id {amount, version})', async () => {
    const card = withDeal({ amount: null });
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.type(screen.getByLabelText('Summa'), '99000');
    await waitFor(
      () =>
        expect(store.calls.find((c) => c.path === `/deals/${card.activeDeal?.id}`)?.body).toEqual({
          amount: '99000',
          version: 4,
        }),
      { timeout: 2000 },
    );
  });
});

describe("1.14.5 bo'limga ko'chirish (F.7.6)", () => {
  it("operator: «Optomga o'tkazish» — tasdiq, POST, ro'yxatga qaytish", async () => {
    const { store, user, router } = renderCard();
    await nameInput();
    await user.click(screen.getByRole('button', { name: "Optomga o'tkazish" }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: "O'tkazish" }));
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.endsWith('/move-segment'))?.body).toEqual({
        to: 'WHOLESALE',
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/clients'));
  });

  it("ruxsat yo'q bo'lsa tugma ko'rinmaydi", async () => {
    renderCard({ permissions: [] });
    await nameInput();
    expect(screen.queryByRole('button', { name: "Optomga o'tkazish" })).not.toBeInTheDocument();
  });

  it('CLIENT_PHONE_TAKEN — «avval birlashtiring» va havola', async () => {
    const other = '22222222-3333-4444-8555-666666666666';
    const { user } = renderCard();
    await nameInput();
    server.use(
      http.post(`${API}/clients/:id/move-segment`, () =>
        apiError(409, 'CLIENT_PHONE_TAKEN', { phone: '+998', clientId: other }),
      ),
    );
    await user.click(screen.getByRole('button', { name: "Optomga o'tkazish" }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: "O'tkazish" }));
    expect(await within(dialog).findByText(/Avval kartalarni birlashtiring/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link')).toHaveAttribute('href', `/clients/${other}`);
  });
});

describe('Slotlar (F.6.3, keyingi modullar)', () => {
  it("ulangan komponent o'z joyida chiziladi va props oladi", async () => {
    const off = registerClientCardSlot('chat', ({ clientId }) => <p>chat:{clientId}</p>);
    const { store } = renderCard();
    await nameInput();
    expect(screen.getByText(`chat:${store.card.id}`)).toBeInTheDocument();
    act(() => off());
    expect(screen.queryByText(`chat:${store.card.id}`)).not.toBeInTheDocument();
  });
});
