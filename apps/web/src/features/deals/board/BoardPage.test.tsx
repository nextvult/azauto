import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Permission } from '@azauto/shared';
import { apiErrorOf, delay, HttpResponse, makeAdmin, makeUser, setViewportWidth } from '@/test';
import { renderRoutes, renderWithProviders } from '@/test/renderWithProviders';
import { dealsRoutes } from '../routes';
import { registerDealsRealtime, resetForTests as resetDealsRealtime } from '../realtime';
import { makeBoard, makeDeal, makeDealCard, makeStageColumn } from '../testing/factories';
import {
  mockBoard,
  mockColumn,
  mockCreateClient,
  mockDealAction,
  mockUsers,
  setupStages,
} from '../testing/handlers';
import BoardPage from './BoardPage';

const ROUTE = '/deals';

function setup(o: { route?: string; admin?: boolean; permissions?: Permission[] } = {}) {
  return renderWithProviders(<BoardPage />, {
    route: o.route ?? ROUTE,
    path: ROUTE,
    user: o.admin ? makeAdmin() : makeUser(),
    ...(o.permissions ? { permissions: o.permissions } : {}),
  });
}

const column = (name: string) => screen.getByRole('region', { name });
const findColumn = (name: string) => screen.findByRole('region', { name });
const cardIn = (col: HTMLElement, name: string) => within(col).queryByRole('article', { name });

/** Ikki bosqich, birinchisida ikki kartochka — ko'p testlar uchun asos. */
function basicBoard() {
  const [s1, s2] = setupStages(['Yangi', 'Qiziqdi']);
  const ali = makeDealCard({ clientName: 'Ali Valiyev', amount: '125000.00', needsReply: true });
  const vali = makeDealCard({ clientName: 'Vali Aliyev' });
  const board = makeBoard(
    [makeStageColumn(s1!.id, [ali, vali], { sumUzs: '125000.00' }), makeStageColumn(s2!.id, [])],
    { unsortedCount: 3, noTaskCount: 2 },
  );
  return { s1: s1!, s2: s2!, ali, vali, board };
}

afterEach(() => resetDealsRealtime());

describe("BoardPage — ko'rinish", () => {
  it('ustunlar bosqichlardan, kartochka va sonlar chiziladi; mijoz kartasiga havola', async () => {
    const { ali, board } = basicBoard();
    mockBoard(board);
    setup();

    const first = await findColumn('Yangi');
    expect(column('Qiziqdi')).toBeInTheDocument();
    const card = cardIn(first, 'Ali Valiyev')!;
    expect(within(card).getByRole('link', { name: 'Ali Valiyev' })).toHaveAttribute(
      'href',
      `/clients/${ali.clientId}`,
    );
    expect(within(card).getByText('Javob kerak')).toBeInTheDocument();
    expect(within(first).getByLabelText('Murojaatlar soni: 2')).toHaveTextContent('2');
    expect(screen.getByRole('link', { name: 'Yangi kelganlar: 3' })).toHaveAttribute(
      'href',
      '/deals/unsorted',
    );
    expect(screen.getByRole('button', { name: "Vazifa qo'yilmaganlar 2" })).toBeInTheDocument();
    // Bo'sh ustun — matnsiz (F.1.5): kartochka ham, «Murojaat yo'q» yozuvi ham yo'q.
    expect(within(column('Qiziqdi')).queryByRole('article')).toBeNull();
    expect(within(column('Qiziqdi')).queryByText("Murojaat yo'q")).toBeNull();
    // Ustun summasi bitta qatorda; summasiz ustunda «summa hali yo'q» yozilmaydi.
    expect(within(first).getByTitle('Summa (oxirgi 30 kun)')).toBeInTheDocument();
    expect(within(column('Qiziqdi')).queryByTitle('Summa (oxirgi 30 kun)')).toBeNull();
    expect(screen.queryByText("summa hali yo'q")).toBeNull();
  });

  it("telefonda: tepada bosqichlar qatori (joriy ustun belgilangan), kompyuterda yo'q", async () => {
    const { board } = basicBoard();
    mockBoard(board);
    const desk = setup();
    await findColumn('Yangi');
    expect(screen.queryByRole('navigation', { name: 'Bosqichlar' })).toBeNull();
    desk.unmount();

    setViewportWidth(500);
    try {
      setup();
      const nav = await screen.findByRole('navigation', { name: 'Bosqichlar' });
      const items = within(nav).getAllByRole('button');
      expect(items.map((b) => b.textContent)).toEqual(['Yangi2', 'Qiziqdi0']);
      expect(items[0]).toHaveAttribute('aria-current', 'true');
    } finally {
      setViewportWidth(1280);
    }
  });

  it("toza interfeys: doska ostida legenda va yo'riqnoma yo'q", async () => {
    const { board } = basicBoard();
    mockBoard(board);
    setup();
    await findColumn('Yangi');
    expect(document.querySelector('.deal-legend')).toBeNull();
    expect(screen.queryByText(/mijoz kartasi/i)).not.toBeInTheDocument();
  });

  it('doska yuklanmasa xato va qayta urinish', async () => {
    setupStages(['Yangi']);
    let fail = true;
    mockBoard(() => (fail ? apiErrorOf('VALIDATION_ERROR') : makeBoard([])));
    const { user } = setup();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});

describe("BoardPage — filtrlar URL'da", () => {
  it("URL'dagi filtr so'rovga ketadi; «yopilganlar» belgisi URL'ga yoziladi va WON/LOST ustunlari chiqadi", async () => {
    const { board } = basicBoard();
    const won = makeDealCard({ clientName: 'Sotilgan Mijoz' });
    const seen = mockBoard((url) =>
      url.searchParams.get('includeClosed') === 'true'
        ? {
            ...board,
            won: { count: 1, sumUzs: '0.00', oldCount: 0, items: [won], nextCursor: null },
            lost: { count: 0, sumUzs: '0.00', oldCount: 0, items: [], nextCursor: null },
          }
        : board,
    );
    const { user, router } = setup({ route: '/deals?q=ali&noTask=1' });
    await findColumn('Yangi');
    expect(seen[0]!.url.searchParams.get('q')).toBe('ali');
    expect(seen[0]!.url.searchParams.get('noTask')).toBe('true');
    expect(screen.getByLabelText('Qidirish')).toHaveValue('ali');

    await user.click(screen.getByRole('button', { name: /^Yopilganlar/ }));
    expect(router.state.location.search).toContain('closed=1');
    const wonCol = await findColumn('Sotildi');
    expect(cardIn(wonCol, 'Sotilgan Mijoz')).toBeInTheDocument();
    expect(seen.at(-1)!.url.searchParams.get('includeClosed')).toBe('true');
  });

  it("qidiruv 2 belgidan boshlab URL va so'rovga tushadi", async () => {
    const { board } = basicBoard();
    const seen = mockBoard(board);
    const { user, router } = setup();
    await findColumn('Yangi');
    await user.type(screen.getByLabelText('Qidirish'), 'a');
    await user.type(screen.getByLabelText('Qidirish'), 'l');
    await waitFor(() => expect(router.state.location.search).toBe('?q=al'));
    await waitFor(() => expect(seen.at(-1)!.url.searchParams.get('q')).toBe('al'));
    expect(seen.some((s) => s.url.searchParams.get('q') === 'a')).toBe(false);
  });

  it('A-09: faqat belgilardan iborat qidiruv — butun doska emas, «topilmadi» holati', async () => {
    const { board } = basicBoard();
    mockBoard(board);
    setup({ route: `${ROUTE}?q=${encodeURIComponent('<b>')}` });
    expect(await screen.findByText("«<b>» bo'yicha hech narsa topilmadi")).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Yangi' })).not.toBeInTheDocument();
  });

  it("admin: «Mas'ul» filtri xodimlar ro'yxatidan, tanlov URL va so'rovga yoziladi", async () => {
    const { board } = basicBoard();
    const seen = mockBoard(board);
    const owner = { id: '11111111-1111-4111-8111-111111111111', name: 'Dilya' };
    const users = mockUsers([owner]);
    const { user, router } = setup({ admin: true });
    await findColumn('Yangi');
    const select = screen.getByLabelText("Mas'ul");
    await waitFor(() =>
      expect(within(select).getByRole('option', { name: 'Dilya' })).toBeInTheDocument(),
    );
    expect(users[0]!.url.searchParams.get('isActive')).toBe('true');
    await user.selectOptions(select, owner.id);
    expect(router.state.location.search).toContain(`owner=${owner.id}`);
    await waitFor(() => expect(seen.at(-1)!.url.searchParams.get('ownerId')).toBe(owner.id));
  });

  it("ruxsatsiz: operatorda «Mas'ul» filtri yo'q va URL'dagi owner yuborilmaydi", async () => {
    const { board } = basicBoard();
    const seen = mockBoard(board);
    setup({ route: '/deals?owner=11111111-1111-4111-8111-111111111111' });
    await findColumn('Yangi');
    expect(screen.queryByLabelText("Mas'ul")).not.toBeInTheDocument();
    expect(seen[0]!.url.searchParams.get('ownerId')).toBeNull();
  });
});

describe('BoardPage — ustun sahifalari', () => {
  it('«Yana yuklash» ustunning keyingi sahifasini kursor bilan oladi', async () => {
    const [s1] = setupStages(['Yangi']);
    const first = Array.from({ length: 3 }, () => makeDealCard());
    const more = makeDealCard({ clientName: 'Keyingi Sahifa' });
    mockBoard(makeBoard([makeStageColumn(s1!.id, first, { count: 4, nextCursor: 'c1' })]));
    const seen = mockColumn(() => ({ items: [more], nextCursor: null }));
    const { user } = setup();
    const col = await findColumn('Yangi');
    const moreButton = within(col).getByRole('button', { name: 'Yana yuklash' });
    // Sentinel ro'yxat bilan bitta aylanadigan konteynerda: ustun pastiga aylantirilgandagina ko'rinadi.
    expect(moreButton.closest('.deal-list-scroll')).not.toBeNull();
    await user.click(moreButton);
    expect(await within(col).findByRole('article', { name: 'Keyingi Sahifa' })).toBeInTheDocument();
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url.pathname).toBe(`/api/v1/deals/board/stages/${s1!.id}`);
    expect(seen[0]!.url.searchParams.get('cursor')).toBe('c1');
    expect(within(col).queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
  });

  it('«Eskilar (N)» old=true bilan alohida olinadi', async () => {
    const [s1] = setupStages(['Yangi']);
    mockBoard(makeBoard([makeStageColumn(s1!.id, [makeDealCard()], { oldCount: 2 })]));
    const seen = mockColumn(() => ({
      items: [makeDealCard({ clientName: 'Eski Mijoz' })],
      nextCursor: null,
    }));
    const { user } = setup();
    const col = await findColumn('Yangi');
    const toggle = within(col).getByRole('button', { name: 'Eskilar (2)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(await within(col).findByRole('article', { name: 'Eski Mijoz' })).toBeInTheDocument();
    expect(seen[0]!.url.searchParams.get('old')).toBe('true');
    // A-04: ochilgandan keyin ham sarlavha-tugma joyida (bo'lim nomi), qayta bosilsa yig'iladi.
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(col).getByRole('list', { name: 'Yangi: eskilar' })).toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(col).queryByRole('article', { name: 'Eski Mijoz' })).not.toBeInTheDocument();
  });

  it("filtr o'zgarib yangi javob kelguncha (eski doska ko'rinadi) ustun ochilmaydi: eski kursor yangi filtr bilan so'ralmaydi", async () => {
    const [s1] = setupStages(['Yangi']);
    const old = [makeDealCard({ clientName: 'Eski Kartochka' })];
    const found = makeDealCard({ clientName: 'Topilgan' });
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    mockBoard(async (url) => {
      if (url.searchParams.get('q') !== 'to') {
        return makeBoard([makeStageColumn(s1!.id, old, { count: 5, nextCursor: 'c1' })]);
      }
      await gate;
      return makeBoard([makeStageColumn(s1!.id, [found])]);
    });
    const seen = mockColumn(() => ({ items: [], nextCursor: null }));
    const { user, router } = setup();
    const col = await findColumn('Yangi');
    expect(within(col).getByRole('button', { name: 'Yana yuklash' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Qidirish'), 'to');
    await waitFor(() => expect(router.state.location.search).toBe('?q=to'));
    // Eski natija hali ko'rinadi (placeholder), lekin uni «ochib» bo'lmaydi.
    await waitFor(() =>
      expect(
        within(column('Yangi')).queryByRole('button', { name: 'Yana yuklash' }),
      ).not.toBeInTheDocument(),
    );
    expect(cardIn(column('Yangi'), 'Eski Kartochka')).toBeInTheDocument();

    release();
    expect(
      await within(column('Yangi')).findByRole('article', { name: 'Topilgan' }),
    ).toBeInTheDocument();
    expect(cardIn(column('Yangi'), 'Eski Kartochka')).toBeNull();
    expect(seen).toHaveLength(0);
  });

  it("20 dan ko'p kartochka virtual ro'yxatda (aria-setsize — to'liq son)", async () => {
    const [s1] = setupStages(['Yangi']);
    const cards = Array.from({ length: 30 }, () => makeDealCard());
    mockBoard(makeBoard([makeStageColumn(s1!.id, cards)]));
    // jsdom o'lcham bermaydi: virtual ro'yxat konteyneriga balandlik beriladi.
    const size = (el: HTMLElement, full: number) =>
      el.classList.contains('deal-list-scroll') ? full : 100;
    const h = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return size(this, 600);
    });
    const w = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(280);
    setup();
    const col = await findColumn('Yangi');
    const items = await within(col).findAllByRole('listitem');
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThan(30);
    expect(items[0]).toHaveAttribute('aria-setsize', '30');
    h.mockRestore();
    w.mockRestore();
  });
});

describe("BoardPage — bosqichni o'zgartirish (F.5.5)", () => {
  it("T15: sudrab tashlash darhol ko'rinadi, PATCH version bilan; xato bo'lsa rollback", async () => {
    const { s2, ali, board } = basicBoard();
    mockBoard(board);
    const patch = mockDealAction('patch', 'stage', async () => {
      await delay(50);
      return apiErrorOf('STAGE_INVALID');
    });
    setup();
    const from = await findColumn('Yangi');
    const to = column('Qiziqdi');
    const card = cardIn(from, 'Ali Valiyev')!;
    fireEvent.dragStart(card);
    fireEvent.dragOver(to);
    fireEvent.drop(to);

    // Optimistic: server javobidan oldin (PATCH 50 ms kechikadi).
    await waitFor(() => expect(cardIn(column('Qiziqdi'), 'Ali Valiyev')).toBeInTheDocument());
    expect(cardIn(column('Yangi'), 'Ali Valiyev')).toBeNull();
    expect(within(column('Qiziqdi')).getByLabelText('Murojaatlar soni: 1')).toBeInTheDocument();

    await waitFor(() => expect(patch).toHaveLength(1));
    expect(patch[0]!.body).toEqual({ stageId: s2.id, version: ali.version });
    // Rollback.
    await waitFor(() => expect(cardIn(column('Yangi'), 'Ali Valiyev')).toBeInTheDocument());
    expect(cardIn(column('Qiziqdi'), 'Ali Valiyev')).toBeNull();
    expect(await screen.findByText("Bosqich noto'g'ri.")).toBeInTheDocument();
  });

  it("T15: klaviatura (kartochka menyusi) bilan ko'chirish; muvaffaqiyatda yangi version keshga", async () => {
    const { s1, s2, ali, board } = basicBoard();
    let moved = false;
    mockBoard(() =>
      moved
        ? makeBoard([
            makeStageColumn(
              s1.id,
              board.stages[0]!.items.filter((c) => c.dealId !== ali.dealId),
            ),
            makeStageColumn(s2.id, [{ ...ali, version: 2 }]),
          ])
        : board,
    );
    const patch = mockDealAction('patch', 'stage', (_b, id) => {
      moved = true;
      return HttpResponse.json(makeDeal({ id, stageId: s2.id, version: 2 }));
    });
    const { user } = setup();
    const from = await findColumn('Yangi');
    await user.click(
      within(cardIn(from, 'Ali Valiyev')!).getByRole('button', { name: 'Ali Valiyev: amallar' }),
    );
    await user.click(screen.getByRole('menuitem', { name: "«Qiziqdi» bosqichiga o'tkazish" }));
    await waitFor(() => expect(cardIn(column('Qiziqdi'), 'Ali Valiyev')).toBeInTheDocument());
    await waitFor(() => expect(patch).toHaveLength(1));
    expect(patch[0]!.body).toEqual({ stageId: s2.id, version: 1 });
    await waitFor(() => expect(cardIn(column('Qiziqdi'), 'Ali Valiyev')).toBeInTheDocument());
  });

  it('T16: 409 CONFLICT — rollback, doska qayta olinadi, toast; avtomatik qayta yuborilmaydi', async () => {
    const { board } = basicBoard();
    const boards = mockBoard(board);
    const patch = mockDealAction('patch', 'stage', () => apiErrorOf('CONFLICT', { version: 5 }));
    setup();
    const from = await findColumn('Yangi');
    const before = boards.length;
    fireEvent.dragStart(cardIn(from, 'Ali Valiyev')!);
    fireEvent.dragOver(column('Qiziqdi'));
    fireEvent.drop(column('Qiziqdi'));

    expect(
      await screen.findByText(
        "Yozuv boshqa xodim tomonidan o'zgartirildi. Yangi holat yuklandi, amalni qayta bajaring.",
      ),
    ).toBeInTheDocument();
    expect(cardIn(column('Yangi'), 'Ali Valiyev')).toBeInTheDocument();
    expect(cardIn(column('Qiziqdi'), 'Ali Valiyev')).toBeNull();
    await waitFor(() => expect(boards.length).toBeGreaterThan(before));
    await act(() => delay(50));
    expect(patch).toHaveLength(1);
  });

  it('T16: «Javob kerak» (mark-unread) optimistic; 409 da bir marta qayta yuboriladi', async () => {
    const { vali, board } = basicBoard();
    mockBoard(board);
    let calls = 0;
    const seen = mockDealAction('post', 'mark-unread', (_b, id) => {
      calls += 1;
      if (calls === 1) return apiErrorOf('CONFLICT');
      return HttpResponse.json(makeDeal({ id, needsReply: true, version: 3 }));
    });
    const { user } = setup();
    const from = await findColumn('Yangi');
    const card = cardIn(from, 'Vali Aliyev')!;
    expect(within(card).queryByText('Javob kerak')).toBeNull();
    await user.click(within(card).getByRole('button', { name: 'Vali Aliyev: amallar' }));
    await user.click(screen.getByRole('menuitem', { name: '«Javob kerak» deb belgilash' }));
    await waitFor(() =>
      expect(
        within(cardIn(column('Yangi'), 'Vali Aliyev')!).getByText('Javob kerak'),
      ).toBeInTheDocument(),
    );
    await waitFor(() => expect(seen).toHaveLength(2));
    expect(seen.every((s) => s.url.pathname === `/api/v1/deals/${vali.dealId}/mark-unread`)).toBe(
      true,
    );
  });
});

describe('BoardPage — yopish amallari (oyna)', () => {
  it('T26: OTHER → izoh majburiy; OUT_OF_STOCK → tovar matni majburiy; sabab bilan yuboriladi', async () => {
    const { ali, board } = basicBoard();
    mockBoard(board);
    const lose = mockDealAction('post', 'lose', (_b, id) =>
      HttpResponse.json(makeDeal({ id, status: 'LOST' })),
    );
    const { user } = setup();
    const from = await findColumn('Yangi');
    await user.click(
      within(cardIn(from, 'Ali Valiyev')!).getByRole('button', { name: 'Ali Valiyev: amallar' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Olmadi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Olmadi: Ali Valiyev' });
    const submit = within(dialog).getByRole('button', { name: 'Murojaatni yopish' });

    // Sabab tanlanmagan.
    await user.click(submit);
    expect(await within(dialog).findByText('Sabab tanlanmagan')).toBeInTheDocument();

    // OTHER: izoh majburiy.
    await user.click(within(dialog).getByRole('radio', { name: 'Boshqa sabab' }));
    await user.click(submit);
    expect(await within(dialog).findByText('Bu sabab uchun izoh majburiy')).toBeInTheDocument();

    // OUT_OF_STOCK: tovar matni majburiy.
    await user.click(within(dialog).getByRole('radio', { name: "Tovar yo'q edi" }));
    await user.click(submit);
    expect(
      await within(dialog).findByText('Bu sabab uchun tovar nomi majburiy'),
    ).toBeInTheDocument();
    expect(lose).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/Qaysi tovar kerak edi/), 'Kolodka');
    await user.click(submit);
    await waitFor(() => expect(lose).toHaveLength(1));
    expect(lose[0]!.body).toEqual({
      reasonCode: 'OUT_OF_STOCK',
      productText: 'Kolodka',
      version: ali.version,
    });
    expect(await screen.findByText('Ali Valiyev: olmadi')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('T26: OTHER izoh bilan yuboriladi', async () => {
    const { board } = basicBoard();
    mockBoard(board);
    const lose = mockDealAction('post', 'lose', (_b, id) =>
      HttpResponse.json(makeDeal({ id, status: 'LOST' })),
    );
    const { user } = setup();
    const from = await findColumn('Yangi');
    await user.click(
      within(cardIn(from, 'Vali Aliyev')!).getByRole('button', { name: 'Vali Aliyev: amallar' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Olmadi' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Boshqa sabab' }));
    await user.type(within(dialog).getByLabelText(/Izoh/), 'Qimmat dedi');
    await user.click(within(dialog).getByRole('button', { name: 'Murojaatni yopish' }));
    await waitFor(() => expect(lose).toHaveLength(1));
    expect(lose[0]!.body).toMatchObject({ reasonCode: 'OTHER', comment: 'Qimmat dedi' });
  });

  it('Sotildi: summa bilan; DEAL_WON_ONLY_FROM_ORDER xatosi oynada qoladi', async () => {
    const { ali, board } = basicBoard();
    mockBoard(board);
    let block = true;
    const win = mockDealAction('post', 'win', (_b, id) =>
      block
        ? apiErrorOf('DEAL_WON_ONLY_FROM_ORDER')
        : HttpResponse.json(makeDeal({ id, status: 'WON' })),
    );
    const { user } = setup();
    const from = await findColumn('Yangi');
    await user.click(
      within(cardIn(from, 'Ali Valiyev')!).getByRole('button', { name: 'Ali Valiyev: amallar' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Sotildi deb belgilash' }));
    const dialog = await screen.findByRole('dialog');
    const amount = within(dialog).getByLabelText('Summa (ixtiyoriy)');
    expect(amount).toHaveValue('125000.00');
    await user.clear(amount);
    await user.type(amount, '12,345');
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(await within(dialog).findByText(/Summa noto'g'ri/)).toBeInTheDocument();
    expect(win).toHaveLength(0);

    await user.clear(amount);
    await user.type(amount, '130000');
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(win).toHaveLength(1));
    expect(within(dialog).getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    block = false;
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(win).toHaveLength(2));
    expect(win[1]!.body).toEqual({ amount: '130000', version: ali.version });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Qayta ochish (yopilgan ustunda): DEAL_ACTIVE_EXISTS oynada, oyna ochiq qoladi', async () => {
    const [s1] = setupStages(['Yangi']);
    const lost = makeDealCard({ clientName: 'Yopilgan Mijoz', version: 4 });
    mockBoard(
      makeBoard([makeStageColumn(s1!.id, [])], {
        won: { count: 0, sumUzs: '0.00', oldCount: 0, items: [], nextCursor: null },
        lost: { count: 1, sumUzs: '0.00', oldCount: 0, items: [lost], nextCursor: null },
      }),
    );
    const reopen = mockDealAction('post', 'reopen', () => apiErrorOf('DEAL_ACTIVE_EXISTS'));
    const { user } = setup({ route: '/deals?closed=1' });
    const col = await findColumn('Olmadi');
    await user.click(
      within(cardIn(col, 'Yopilgan Mijoz')!).getByRole('button', {
        name: 'Yopilgan Mijoz: amallar',
      }),
    );
    // Yopilgan kartochkada ko'chirish/yopish yo'q — faqat qayta ochish.
    expect(screen.queryByRole('menuitem', { name: 'Sotildi deb belgilash' })).toBeNull();
    await user.click(screen.getByRole('menuitem', { name: 'Qayta ochish' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Qayta ochish' }));
    expect(await within(dialog).findByText('Sabab majburiy (500 belgigacha)')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Sabab/), 'Yana keldi');
    await user.click(within(dialog).getByRole('button', { name: 'Qayta ochish' }));
    await waitFor(() => expect(reopen).toHaveLength(1));
    expect(reopen[0]!.body).toEqual({ reason: 'Yana keldi', version: 4 });
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Spam sabab bilan', async () => {
    const { board } = basicBoard();
    mockBoard(board);
    const spam = mockDealAction('post', 'spam', (_b, id) =>
      HttpResponse.json(makeDeal({ id, status: 'SPAM' })),
    );
    const { user } = setup();
    const from = await findColumn('Yangi');
    await user.click(
      within(cardIn(from, 'Ali Valiyev')!).getByRole('button', { name: 'Ali Valiyev: amallar' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Spam' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Adashib yozgan' }));
    await user.click(within(dialog).getByRole('button', { name: 'Spam deb belgilash' }));
    await waitFor(() => expect(spam).toHaveLength(1));
    expect(spam[0]!.body).toEqual({ reason: 'WRONG_CHAT', version: 1 });
  });

  it("Summa: bo'sh — null, PATCH /deals/:id", async () => {
    const { ali, board } = basicBoard();
    mockBoard(board);
    const patch = mockDealAction('patch', '', (_b, id) => HttpResponse.json(makeDeal({ id })));
    const { user } = setup();
    const from = await findColumn('Yangi');
    await user.click(
      within(cardIn(from, 'Ali Valiyev')!).getByRole('button', { name: 'Ali Valiyev: amallar' }),
    );
    await user.click(screen.getByRole('menuitem', { name: "Summani o'zgartirish" }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Summa'));
    await user.click(within(dialog).getByRole('button', { name: 'Summani saqlash' }));
    await waitFor(() => expect(patch).toHaveLength(1));
    expect(patch[0]!.url.pathname).toBe(`/api/v1/deals/${ali.dealId}`);
    expect(patch[0]!.body).toEqual({ amount: null, version: ali.version });
  });
});

describe('BoardPage — oyna kiritishlari (sinov topilmalari)', () => {
  async function openAction(menuItem: string, name = 'Ali Valiyev') {
    const r = setup();
    const from = await findColumn('Yangi');
    await r.user.click(
      within(cardIn(from, name)!).getByRole('button', { name: `${name}: amallar` }),
    );
    await r.user.click(screen.getByRole('menuitem', { name: menuItem }));
    return { ...r, dialog: await screen.findByRole('dialog') };
  }

  it("A-08: summa «1 250 000,50» (kartochkadagi ko'rinish) qabul qilinadi → 1250000.50", async () => {
    const { ali, board } = basicBoard();
    mockBoard(board);
    const patch = mockDealAction('patch', '', (_b, id) => HttpResponse.json(makeDeal({ id })));
    const { user, dialog } = await openAction("Summani o'zgartirish");
    const input = within(dialog).getByLabelText('Summa');
    await user.clear(input);
    await user.type(input, '1 250 000,50');
    await user.click(within(dialog).getByRole('button', { name: 'Summani saqlash' }));
    await waitFor(() => expect(patch).toHaveLength(1));
    expect(patch[0]!.body).toEqual({ amount: '1250000.50', version: ali.version });
  });

  it("A-11: bir tick ichida ikki marta submit — bitta so'rov", async () => {
    const { board } = basicBoard();
    mockBoard(board);
    const patch = mockDealAction('patch', '', async (_b, id) => {
      await delay(30);
      return HttpResponse.json(makeDeal({ id }));
    });
    const { dialog } = await openAction("Summani o'zgartirish");
    const form = dialog.querySelector('form')!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await waitFor(() => expect(patch).toHaveLength(1));
    await act(() => delay(80));
    expect(patch).toHaveLength(1);
  });

  it("dirty: o'zgargan oynada «Bekor qilish» va Esc avval tasdiq so'raydi; toza oyna darhol yopiladi", async () => {
    const { board } = basicBoard();
    mockBoard(board);
    const { user, dialog } = await openAction('Olmadi');
    // Toza forma — tasdiqsiz yopiladi.
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const from = column('Yangi');
    await user.click(
      within(cardIn(from, 'Ali Valiyev')!).getByRole('button', { name: 'Ali Valiyev: amallar' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Olmadi' }));
    const d2 = await screen.findByRole('dialog', { name: 'Olmadi: Ali Valiyev' });
    await user.type(within(d2).getByLabelText(/Izoh/), 'Qimmat');
    await user.click(within(d2).getByRole('button', { name: 'Bekor qilish' }));
    const confirm = await screen.findByRole('dialog', { name: "O'zgarishlar saqlanmagan" });
    await user.click(within(confirm).getByRole('button', { name: 'Davom etish' }));
    expect(within(d2).getByLabelText(/Izoh/)).toHaveValue('Qimmat');

    await user.keyboard('{Escape}');
    const confirm2 = await screen.findByRole('dialog', { name: "O'zgarishlar saqlanmagan" });
    // «×» ham «Yopish» deb ataladi — footer'dagi tasdiq tugmasi.
    await user.click(
      within(confirm2.querySelector('footer')!).getByRole('button', { name: 'Yopish' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('A-05: «Olmadi» — uzun izoh uchun «juda uzun» xabari (majburiy emas)', async () => {
    const { board } = basicBoard();
    mockBoard(board);
    const lose = mockDealAction('post', 'lose', (_b, id) =>
      HttpResponse.json(makeDeal({ id, status: 'LOST' })),
    );
    const { user, dialog } = await openAction('Olmadi');
    await user.click(within(dialog).getByRole('radio', { name: 'Boshqa sabab' }));
    const comment = within(dialog).getByLabelText(/Izoh/);
    expect(comment).toHaveAttribute('maxlength', '1000');
    // `maxlength` yozishni cheklaydi; dastur orqali kiritilgan (masalan avtoto'ldirish) matn ham tekshiriladi.
    fireEvent.change(comment, { target: { value: 'x'.repeat(1005) } });
    await user.click(within(dialog).getByRole('button', { name: 'Murojaatni yopish' }));
    expect(await within(dialog).findByText('Izoh juda uzun (1000 belgigacha)')).toBeInTheDocument();
    expect(within(dialog).queryByText('Bu sabab uchun izoh majburiy')).not.toBeInTheDocument();
    expect(lose).toHaveLength(0);
  });
});

describe('BoardPage — yangi mijoz (POST /clients)', () => {
  it('validatsiya, CLIENT_EXISTS → mavjud kartaga havola, keyin muvaffaqiyat', async () => {
    const { board } = basicBoard();
    const boards = mockBoard(board);
    const existingId = '22222222-2222-4222-8222-222222222222';
    let exists = true;
    const create = mockCreateClient(() =>
      exists
        ? apiErrorOf('CLIENT_EXISTS', { clientId: existingId })
        : HttpResponse.json({ id: existingId }, { status: 201 }),
    );
    const { user } = setup();
    await findColumn('Yangi');
    await user.click(screen.getByRole('button', { name: 'Yangi murojaat' }));
    const dialog = await screen.findByRole('dialog', { name: 'Yangi murojaat' });
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(await within(dialog).findByText('Ism majburiy (150 belgigacha)')).toBeInTheDocument();
    expect(create).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/Ism/), 'Sardor');
    await user.type(within(dialog).getByLabelText(/Telefon/), '90 123 45 67');
    await user.type(within(dialog).getByLabelText('Avtomobil modeli'), 'Cobalt');
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(create).toHaveLength(1));
    expect(create[0]!.body).toEqual({
      name: 'Sardor',
      phone: '90 123 45 67',
      vehicle: { model: 'Cobalt' },
    });
    expect(
      await within(dialog).findByRole('link', { name: 'Mavjud mijoz kartasini ochish' }),
    ).toHaveAttribute('href', `/clients/${existingId}`);

    exists = false;
    const before = boards.length;
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText("Sardor qo'shildi")).toBeInTheDocument();
    await waitFor(() => expect(boards.length).toBeGreaterThan(before));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('BoardPage — realtime', () => {
  it("T18: deal.stage_changed kartochkani ustunlar orasida ko'chiradi (idempotent)", async () => {
    registerDealsRealtime();
    const { s1, s2, ali, board } = basicBoard();
    mockBoard(board);
    const { socket } = setup();
    await findColumn('Yangi');
    const payload = {
      dealId: ali.dealId,
      clientId: ali.clientId,
      from: s1.id,
      to: s2.id,
      version: 2,
      segment: 'RETAIL',
    };
    act(() => socket.serverEmit('deal.stage_changed', payload));
    await waitFor(() => expect(cardIn(column('Qiziqdi'), 'Ali Valiyev')).toBeInTheDocument());
    expect(cardIn(column('Yangi'), 'Ali Valiyev')).toBeNull();
    act(() => socket.serverEmit('deal.stage_changed', payload));
    await act(() => delay(20));
    expect(within(column('Qiziqdi')).getAllByRole('article')).toHaveLength(1);
    expect(within(column('Qiziqdi')).getByLabelText('Murojaatlar soni: 1')).toBeInTheDocument();
    expect(within(column('Yangi')).getByLabelText('Murojaatlar soni: 1')).toBeInTheDocument();
  });
});

describe('dealsRoutes', () => {
  it("/deals marshruti doskani lazy yuklaydi; menyu punkti handle'da", async () => {
    const { board } = basicBoard();
    mockBoard(board);
    renderRoutes([{ path: '/', children: dealsRoutes }], { route: '/deals', user: makeUser() });
    expect(await findColumn('Yangi')).toBeInTheDocument();
    expect(dealsRoutes[0]!.handle).toMatchObject({
      title: 'nav:deals',
      nav: { group: 'sales', order: 30, icon: 'deals' },
    });
  });
});
