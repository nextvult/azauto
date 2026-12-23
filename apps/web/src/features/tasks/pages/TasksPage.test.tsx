import type { Permission } from '@azauto/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuid } from '@/lib/uuid';
import { setSession } from '@/auth/authStore';
import {
  API,
  apiErrorOf,
  createTestQueryClient,
  delay,
  http,
  HttpResponse,
  makeAccessToken,
  makeUser,
  server,
  setViewportWidth,
} from '@/test';
import { prefetchTasksBoard } from '../queries';
import { renderRoutes } from '@/test/renderWithProviders';
import {
  NOW,
  makeBoard,
  makeColumn,
  makeCounts,
  makeTaskCard,
  makeTaskDetail,
} from '../testing/factories';
import { createTaskHandlers } from '../testing/handlers';
import type { TaskBoard } from '../types';
import { TASK_DRAG_TYPE } from '../components/TaskCard';
import DoneTasksPage from './DoneTasksPage';
import TasksPage from './TasksPage';
import TeamTasksPage from './TeamTasksPage';

const ROUTE = '/tasks';

// Faqat `Date` soxtalashtiriladi (taymerlar haqiqiy): «hozir» doskadagi `now` bilan bir xil bo'lsin.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Ichki sahifalar bilan: `/tasks` (doska), `/tasks/done`, `/tasks/team`. */
function setup(route = ROUTE, permissions: Permission[] = []) {
  return renderRoutes(
    [
      { path: ROUTE, element: <TasksPage /> },
      { path: `${ROUTE}/done`, element: <DoneTasksPage /> },
      { path: `${ROUTE}/team`, element: <TeamTasksPage /> },
    ],
    { route, permissions },
  );
}

/** Holatli doska: `GET /tasks/board` joriy `board` ni qaytaradi (tasdiqlangan o'zgarishlar shu yerda). */
function stateful(initial: TaskBoard) {
  const state = { board: initial, calls: [] as URL[] };
  server.use(
    http.get(`${API}/tasks/board`, ({ request }) => {
      state.calls.push(new URL(request.url));
      return HttpResponse.json(state.board);
    }),
    http.get(`${API}/tasks/counts`, () =>
      HttpResponse.json(makeCounts({ auto: 2, recontact: 1, done: 7 })),
    ),
  );
  return state;
}

const column = (name: string) => screen.getByRole('region', { name });

describe('TasksPage: doska', () => {
  it('T16: uch ustun, sonlar, kartochka maydonlari va mijoz havolasi (3.6.7, F.8.2)', async () => {
    const clientId = uuid();
    const overdue = makeTaskCard({
      id: uuid(),
      text: "Qo'ng'iroq qilish",
      isOverdue: true,
      dueAt: '2026-12-14T05:00:00.000Z',
      client: { id: clientId, number: 17, name: 'Alisher' },
    });
    const auto = makeTaskCard({
      text: null,
      origin: 'AUTO',
      autoKind: 'AWAITING_REPLY',
      autoLines: [
        {
          kind: 'AWAITING_REPLY',
          code: 'task.auto.awaitingReply',
          params: {},
          at: '2026-12-14T09:00:00Z',
        },
      ],
      type: 'CHECK_AND_REPLY',
      closeOnlyByCall: true,
    });
    const bare = makeTaskCard({ text: null, type: 'COMPLAINT', dueAt: '2026-12-20T05:00:00.000Z' });
    server.use(
      ...createTaskHandlers({
        board: makeBoard({
          overdue: makeColumn([overdue], { count: 12 }),
          today: makeColumn([auto]),
          upcoming: makeColumn([bare]),
        }),
        counts: makeCounts({ auto: 3 }),
      }),
    );
    setup();

    const over = await screen.findByRole('region', { name: "Muddati o'tgan" });
    expect(within(over).getByText('12')).toBeInTheDocument();
    const card = within(over).getByRole('article', { name: "Qo'ng'iroq qilish" });
    expect(within(card).getByRole('link', { name: '#17 Alisher' })).toHaveAttribute(
      'href',
      `/clients/${clientId}`,
    );
    expect(within(card).getByText('bugun 10:00')).toBeInTheDocument();
    // avtomatik: matn yo'q → autoLines kodi tarjimasi
    const today = column('Bugun');
    expect(within(today).getByText('Mijoz javob bermadi — tekshiring')).toBeInTheDocument();
    expect(within(today).getByText('Avtomatik')).toBeInTheDocument();
    expect(within(today).getByText("Faqat qo'ng'iroq")).toBeInTheDocument();
    // matn ham, autoLines ham yo'q → tur nomi
    expect(
      within(column('Keyingi kunlar')).getByRole('article', { name: 'Shikoyat' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Avtomatik vazifalar 3' }),
    ).toBeInTheDocument();
  });

  it("T17: bo'sh doska — bitta satr (bo'sh guruh chizilmaydi), xato holati va qayta urinish", async () => {
    let fail = true;
    server.use(
      http.get(`${API}/tasks/board`, () =>
        fail ? apiErrorOf('INTERNAL') : HttpResponse.json(makeBoard()),
      ),
      http.get(`${API}/tasks/counts`, () => HttpResponse.json(makeCounts())),
    );
    const { user } = setup();
    const retry = await screen.findByRole('button', { name: 'Qayta urinish' });
    fail = false;
    await user.click(retry);
    // Bo'sh guruhlar chizilmaydi: uchta bo'sh karta o'rniga bitta qisqa satr.
    expect(await screen.findByText("Vazifa yo'q")).toBeInTheDocument();
    expect(screen.getAllByText("Vazifa yo'q")).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'Bugun' })).not.toBeInTheDocument();
  });

  it("T18: filtrlar URL'da: qidiruv, «Avtomatik», «Qayta aloqa»; so'rovga ketadi", async () => {
    const state = stateful(makeBoard());
    const { user, router } = setup();
    await screen.findByText("Vazifa yo'q");

    await user.type(screen.getByRole('searchbox', { name: 'Qidirish' }), 'ali');
    await waitFor(() =>
      expect(state.calls.some((u) => u.searchParams.get('q') === 'ali')).toBe(true),
    );
    expect(router.state.location.search).toContain('q=ali');

    await user.click(screen.getByRole('button', { name: 'Avtomatik vazifalar 2' }));
    await waitFor(() =>
      expect(state.calls.some((u) => u.searchParams.get('only') === 'AUTO')).toBe(true),
    );
    expect(router.state.location.search).toContain('only=AUTO');
    expect(screen.getByRole('button', { name: 'Avtomatik vazifalar 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Qayta aloqa 1' }));
    await waitFor(() =>
      expect(state.calls.some((u) => u.searchParams.get('only') === 'RECONTACT')).toBe(true),
    );
  });

  it("T19: URL'dagi filtr bilan ochiladi; 1 belgi qidiruv so'rovga ketmaydi", async () => {
    const owner = uuid();
    const state = stateful(makeBoard());
    setup(`${ROUTE}?only=RECONTACT&owner=${owner}&q=a`, ['tasks.readAll']);
    // Filtr bo'yicha hammasi bo'sh — uchta bo'sh ustun o'rniga alohida holat (D-10).
    await screen.findByText("Tanlangan filtr bo'yicha ochiq vazifa yo'q");
    const url = state.calls[0]!;
    expect(url.searchParams.get('only')).toBe('RECONTACT');
    expect(url.searchParams.get('ownerId')).toBe(owner);
    expect(url.searchParams.has('q')).toBe(false);
  });

  it("T20: mas'ul filtri faqat tasks.readAll da; kartochkada mas'ul ismi", async () => {
    const ali = { id: uuid(), name: 'Alibek', role: 'OPERATOR', isActive: true };
    server.use(
      ...createTaskHandlers({
        board: makeBoard({
          today: makeColumn([makeTaskCard({ owner: { id: ali.id, name: 'Alibek' } })]),
        }),
      }),
      http.get(`${API}/users`, () => HttpResponse.json({ items: [ali], nextCursor: null })),
    );
    const { user, unmount } = setup(ROUTE, ['tasks.readAll', 'users.readBasic']);
    const select = await screen.findByRole('combobox', { name: "Mas'ul" });
    await screen.findByRole('option', { name: 'Alibek' });
    expect(within(column('Bugun')).getByText('Alibek')).toBeInTheDocument();
    await user.selectOptions(select, 'Alibek');
    expect(select).toHaveValue(ali.id);
    unmount();

    // ruxsat yo'q: filtr ko'rinmaydi
    setup(ROUTE, []);
    await screen.findByRole('region', { name: 'Bugun' });
    expect(screen.queryByRole('combobox', { name: "Mas'ul" })).not.toBeInTheDocument();
  });

  it("T20b (D-10, D-11, D-12): bo'sh natijada tozalash; mas'ul ro'yxatida faqat vazifa ola oladiganlar; «Orqaga» oldingi filtr", async () => {
    const ali = { id: uuid(), name: 'Alibek', role: 'OPERATOR', isActive: true };
    const optom = { id: uuid(), name: 'Optom Olim', role: 'WHOLESALE_MANAGER', isActive: true };
    server.use(
      ...createTaskHandlers({ board: makeBoard() }),
      http.get(`${API}/users`, () => HttpResponse.json({ items: [ali, optom], nextCursor: null })),
    );
    const { user, router } = setup(`${ROUTE}?q=yo%27q`, ['tasks.readAll', 'users.readBasic']);
    const select = await screen.findByRole('combobox', { name: "Mas'ul" });
    await screen.findByRole('option', { name: 'Alibek' });
    expect(within(select).queryByRole('option', { name: 'Optom Olim' })).not.toBeInTheDocument();

    await user.selectOptions(select, 'Alibek');
    await waitFor(() => expect(router.state.location.search).toContain(`owner=${ali.id}`));
    expect(await screen.findByText("«yo'q» bo'yicha hech narsa topilmadi")).toBeInTheDocument();

    // Filtr tarixga yozilgan: «Orqaga» — mas'ulsiz holat (sahifadan chiqib ketmaydi).
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe(ROUTE);
    expect(router.state.location.search).not.toContain('owner=');
    await act(() => router.navigate(1));

    await user.click(await screen.findByRole('button', { name: 'Filtrni tozalash' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.getByRole('searchbox', { name: 'Qidirish' })).toHaveValue('');
  });

  it("T21: «Yana ko'rsatish (N)» keyingi sahifani kursor bilan oladi (F.5.4)", async () => {
    const first = makeTaskCard({ text: 'Birinchi' });
    const second = makeTaskCard({ text: 'Ikkinchi' });
    const urls: URL[] = [];
    server.use(
      ...createTaskHandlers({
        board: makeBoard({ overdue: makeColumn([first], { count: 2, nextCursor: 'CUR1' }) }),
      }),
      http.get(`${API}/tasks/board/overdue`, ({ request }) => {
        urls.push(new URL(request.url));
        return HttpResponse.json({ items: [second], nextCursor: null });
      }),
    );
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: "Yana ko'rsatish (1)" }));
    expect(await within(column("Muddati o'tgan")).findByText('Ikkinchi')).toBeInTheDocument();
    expect(within(column("Muddati o'tgan")).getByText('Birinchi')).toBeInTheDocument();
    expect(urls).toHaveLength(1);
    expect(urls[0]!.searchParams.get('cursor')).toBe('CUR1');
    expect(screen.queryByRole('button', { name: /Yana ko'rsatish/ })).not.toBeInTheDocument();
  });
});

describe('TasksPage: bajarildi (optimistic, F.5.5)', () => {
  function gated() {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    return { gate, release };
  }

  async function openComplete(task = makeTaskCard({ text: "Qo'ng'iroq", version: 3 })) {
    const state = stateful(makeBoard({ today: makeColumn([task]) }));
    const utils = setup();
    const card = await screen.findByRole('article', { name: "Qo'ng'iroq" });
    await utils.user.click(within(card).getByRole('button', { name: 'Bajarildi' }));
    return { ...utils, state, task };
  }

  it("T22: natija majburiy (validatsiya), so'rov yuborilmaydi", async () => {
    const { user } = await openComplete();
    const dialog = await screen.findByRole('dialog', { name: 'Vazifa natijasi' });
    await user.click(within(dialog).getByRole('button', { name: 'Bajarildi' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Natijani tanlang');
  });

  it("T23: kartochka javobdan OLDIN ketadi; tana to'g'ri; muvaffaqiyatda oyna yopiladi", async () => {
    const { user, state, task } = await openComplete();
    const { gate, release } = gated();
    let body: unknown;
    server.use(
      http.post(`${API}/tasks/:id/complete`, async ({ request, params }) => {
        body = await request.json();
        expect(params.id).toBe(task.id);
        await gate;
        state.board = makeBoard();
        return HttpResponse.json({
          task: makeTaskDetail({ id: task.id, status: 'DONE' }),
          nextTask: null,
        });
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Vazifa natijasi' });
    await user.selectOptions(within(dialog).getByLabelText('Natija'), 'Gaplashdim');
    await user.type(within(dialog).getByLabelText('Izoh'), '  yaxshi  ');
    await user.click(within(dialog).getByRole('button', { name: 'Bajarildi' }));

    // so'rov hali tugamagan, lekin kartochka allaqachon yo'q (optimistic)
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: "Qo'ng'iroq" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('dialog', { name: 'Vazifa natijasi' })).toBeInTheDocument();
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(body).toEqual({ result: 'TALKED', comment: 'yaxshi', version: 3 });
    expect(await screen.findByText('Vazifa bajarildi')).toBeInTheDocument();
  });

  it("T24: keyingi sana ISO (kompaniya zonasida) bo'lib ketadi", async () => {
    const { user } = await openComplete();
    let body: { nextDueAt?: string } = {};
    server.use(
      http.post(`${API}/tasks/:id/complete`, async ({ request }) => {
        body = (await request.json()) as typeof body;
        return HttpResponse.json({
          task: makeTaskDetail({ status: 'DONE' }),
          nextTask: makeTaskDetail(),
        });
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Vazifa natijasi' });
    await user.selectOptions(within(dialog).getByLabelText('Natija'), "Keyinroq bog'lanaman");
    fireEvent.change(within(dialog).getByLabelText('Keyingi aloqa sanasi'), {
      target: { value: '2026-12-20T10:00' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Bajarildi' }));
    await waitFor(() => expect(body.nextDueAt).toBe('2026-12-20T05:00:00.000Z'));
  });

  it('T25: server xatosida kartochka QAYTADI (rollback), xato oynada, oyna ochiq', async () => {
    const { user } = await openComplete();
    server.use(http.post(`${API}/tasks/:id/complete`, () => apiErrorOf('INTERNAL')));
    const dialog = await screen.findByRole('dialog', { name: 'Vazifa natijasi' });
    await user.selectOptions(within(dialog).getByLabelText('Natija'), 'Gaplashdim');
    await user.click(within(dialog).getByRole('button', { name: 'Bajarildi' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('article', { name: "Qo'ng'iroq" })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Vazifa natijasi' })).toBeInTheDocument();
  });

  it('T26: 409 CONFLICT — rollback, oyna yopiladi, toast; avtomatik qayta yuborilmaydi', async () => {
    const { user } = await openComplete();
    let posts = 0;
    server.use(
      http.post(`${API}/tasks/:id/complete`, () => {
        posts += 1;
        return apiErrorOf('CONFLICT');
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Vazifa natijasi' });
    await user.selectOptions(within(dialog).getByLabelText('Natija'), 'Gaplashdim');
    await user.click(within(dialog).getByRole('button', { name: 'Bajarildi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(
      await screen.findByText(/Yozuv boshqa xodim tomonidan o'zgartirildi/),
    ).toBeInTheDocument();
    expect(screen.getByRole('article', { name: "Qo'ng'iroq" })).toBeInTheDocument();
    expect(posts).toBe(1);
  });

  it('T27: 409 TASK_NOT_OPEN — toast va oyna yopiladi', async () => {
    const { user } = await openComplete();
    server.use(http.post(`${API}/tasks/:id/complete`, () => apiErrorOf('TASK_NOT_OPEN')));
    const dialog = await screen.findByRole('dialog', { name: 'Vazifa natijasi' });
    await user.selectOptions(within(dialog).getByLabelText('Natija'), 'Gaplashdim');
    await user.click(within(dialog).getByRole('button', { name: 'Bajarildi' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Vazifa ochiq emas.')).toBeInTheDocument();
  });
});

describe("TasksPage: muddatni ko'chirish", () => {
  async function setupMove() {
    const task = makeTaskCard({
      text: "Ko'chiriladigan",
      version: 5,
      dueAt: '2026-12-14T10:00:00.000Z',
    });
    const state = stateful(makeBoard({ today: makeColumn([task]) }));
    const utils = setup();
    const card = await screen.findByRole('article', { name: "Ko'chiriladigan" });
    return { ...utils, state, task, card };
  }

  it("T28: menyudan «Ertaga»: kartochka darhol keyingi kunlar ustuniga o'tadi, PATCH version bilan", async () => {
    const { user, card, task, state } = await setupMove();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let body: unknown;
    server.use(
      http.patch(`${API}/tasks/:id`, async ({ request }) => {
        body = await request.json();
        await gate;
        return HttpResponse.json(makeTaskDetail({ id: task.id, version: 6 }));
      }),
    );
    await user.click(within(card).getByRole('button', { name: /Muddatni ko'chirish/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Ertaga' }));

    await waitFor(() =>
      expect(
        within(column('Keyingi kunlar')).getByRole('article', { name: "Ko'chiriladigan" }),
      ).toBeInTheDocument(),
    );
    // «Bugun» guruhi bo'shadi: qator so'nib chiqadi, keyin guruh umuman chizilmaydi.
    const todayGroup = screen.queryByRole('region', { name: 'Bugun' });
    if (todayGroup) expect(within(todayGroup).queryByRole('article')).not.toBeInTheDocument();
    release();
    await waitFor(() => expect(body).toMatchObject({ version: 5 }));
    // standart vaqt 14:00 Toshkent = 09:00Z, ertaga
    expect((body as { dueAt: string }).dueAt).toBe('2026-12-15T09:00:00.000Z');
    expect(state.calls.length).toBeGreaterThan(0);
  });

  it("T29: ko'chirish xatosida kartochka eski ustuniga qaytadi + toast (409)", async () => {
    const { user, card } = await setupMove();
    server.use(http.patch(`${API}/tasks/:id`, () => apiErrorOf('CONFLICT')));
    await user.click(within(card).getByRole('button', { name: /Muddatni ko'chirish/ }));
    await user.click(screen.getByRole('menuitem', { name: '3 kundan keyin' }));
    expect(
      await screen.findByText(/Yozuv boshqa xodim tomonidan o'zgartirildi/),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(column('Bugun')).getByRole('article', { name: "Ko'chiriladigan" }),
      ).toBeInTheDocument(),
    );
  });

  it('T30: «Boshqa vaqt…» vazifa oynasini ochadi', async () => {
    const { user, card, task } = await setupMove();
    server.use(
      http.get(`${API}/tasks/${task.id}`, () => HttpResponse.json(makeTaskDetail({ ...task }))),
    );
    await user.click(within(card).getByRole('button', { name: /Muddatni ko'chirish/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Boshqa vaqt…' }));
    expect(
      await screen.findByRole('dialog', { name: 'Vazifa va keyingi aloqa' }),
    ).toBeInTheDocument();
  });

  it("T31: HTML5 sudrash: «Keyingi kunlar» ga tashlansa PATCH; «Muddati o'tgan» ga tashlab bo'lmaydi", async () => {
    const { task, card } = await setupMove();
    const calls: unknown[] = [];
    server.use(
      http.patch(`${API}/tasks/:id`, async ({ request }) => {
        calls.push(await request.json());
        return HttpResponse.json(makeTaskDetail({ id: task.id }));
      }),
    );
    const data = { types: [TASK_DRAG_TYPE], getData: () => task.id, setData: () => {} };
    // Bo'sh guruhlar faqat sudrash paytida chiziladi; «Muddati o'tgan» ga tashlab bo'lmaydi — u yo'q.
    expect(screen.queryByRole('region', { name: 'Keyingi kunlar' })).not.toBeInTheDocument();
    fireEvent.dragStart(card, { dataTransfer: data });
    expect(screen.queryByRole('region', { name: "Muddati o'tgan" })).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
    fireEvent.drop(await screen.findByRole('region', { name: 'Keyingi kunlar' }), {
      dataTransfer: data,
    });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ version: 5, dueAt: '2026-12-15T09:00:00.000Z' });
  });
});

describe('TasksPage: bajarilganlar va mobil', () => {
  it("T32: «Bajarilganlar» ro'yxati `/tasks/done`, natija ko'rsatiladi, «yana yuklash»", async () => {
    const a = makeTaskCard({
      text: 'Bitta',
      status: 'DONE',
      result: 'TALKED',
      resultComment: 'Kelishildi',
      completedAt: '2026-12-14T08:00:00.000Z',
    });
    const b = makeTaskCard({ text: 'Ikkita', status: 'DONE', result: 'RESOLVED' });
    const urls: URL[] = [];
    server.use(
      http.get(`${API}/tasks/counts`, () => HttpResponse.json(makeCounts({ done: 2 }))),
      http.get(`${API}/tasks/done`, ({ request }) => {
        const url = new URL(request.url);
        urls.push(url);
        return HttpResponse.json(
          url.searchParams.get('cursor')
            ? { items: [b], nextCursor: null }
            : { items: [a], nextCursor: 'D1' },
        );
      }),
    );
    const { user } = setup(`${ROUTE}?view=done`);
    expect(await screen.findByRole('article', { name: 'Bitta' })).toBeInTheDocument();
    expect(screen.getByText('Gaplashdim')).toBeInTheDocument();
    expect(screen.getByText('Kelishildi')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bajarildi' })).not.toBeInTheDocument();
    expect(urls[0]!.searchParams.get('limit')).toBe('50');
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    expect(await screen.findByRole('article', { name: 'Ikkita' })).toBeInTheDocument();
    expect(urls[1]!.searchParams.get('cursor')).toBe('D1');
  });

  it("T33: bajarilganlar bo'sh va xato holatlari", async () => {
    let fail = false;
    server.use(
      http.get(`${API}/tasks/counts`, () => HttpResponse.json(makeCounts())),
      http.get(`${API}/tasks/done`, () =>
        fail ? apiErrorOf('INTERNAL') : HttpResponse.json({ items: [], nextCursor: null }),
      ),
    );
    const { unmount } = setup(`${ROUTE}?view=done`);
    expect(await screen.findByText("Bajarilgan vazifa yo'q")).toBeInTheDocument();
    unmount();
    fail = true;
    setup(`${ROUTE}?view=done`);
    expect(await screen.findByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
  });

  it("T34: mobil (≤680px): guruhlar maketdagidek ketma-ket (tablarsiz); sudrash yo'q", async () => {
    setViewportWidth(500);
    server.use(
      ...createTaskHandlers({
        board: makeBoard({
          today: makeColumn([makeTaskCard({ text: 'Bugungi' })]),
          upcoming: makeColumn([makeTaskCard({ text: 'Keyingi' })]),
        }),
      }),
    );
    setup();
    const card = await screen.findByRole('article', { name: 'Bugungi' });
    expect(card).not.toHaveAttribute('draggable', 'true');
    expect(screen.getByRole('article', { name: 'Keyingi' })).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('T35: «Tahrirlash» vazifa oynasini ochadi; «+ Vazifa» yaratish oynasini', async () => {
    const task = makeTaskCard({ text: 'Oyna uchun' });
    server.use(
      ...createTaskHandlers({ board: makeBoard({ today: makeColumn([task]) }) }),
      http.get(`${API}/tasks/${task.id}`, () => HttpResponse.json(makeTaskDetail({ ...task }))),
    );
    const { user } = setup();
    const card = await screen.findByRole('article', { name: 'Oyna uchun' });
    await user.click(within(card).getByRole('button', { name: 'Tahrirlash' }));
    expect(
      await screen.findByRole('dialog', { name: 'Vazifa va keyingi aloqa' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Bekor qilish' }));
    await user.click(screen.getByRole('button', { name: 'Yangi vazifa' }));
    expect(await screen.findByRole('dialog', { name: 'Yangi vazifa' })).toBeInTheDocument();
  });
});

describe('TasksPage: ichki sahifalar (havola-tablar)', () => {
  it("T36: doska ↔ bajarilganlar marshrut bilan; filtr saqlanadi; eski `?view=done` yo'naltiriladi", async () => {
    server.use(
      ...createTaskHandlers({ counts: makeCounts({ done: 4, overdue: 2 }) }),
      http.get(`${API}/tasks/done`, () => HttpResponse.json({ items: [], nextCursor: null })),
    );
    const { user, router, unmount } = setup(`${ROUTE}?q=ali`);
    const tabs = await screen.findByRole('navigation', { name: "Vazifalar bo'limlari" });
    expect(within(tabs).getByRole('link', { name: /Vazifalar/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // Doskada endi «Xodimlar bo'yicha» paneli yo'q.
    expect(screen.queryByText("Xodimlar bo'yicha muddati o'tganlar")).not.toBeInTheDocument();
    await user.click(await within(tabs).findByRole('link', { name: /Bajarilganlar\s*4/ }));
    expect(router.state.location.pathname).toBe('/tasks/done');
    expect(router.state.location.search).toBe('?q=ali');
    expect(await screen.findByText("«ali» bo'yicha hech narsa topilmadi")).toBeInTheDocument();
    unmount();

    const r = setup(`${ROUTE}?view=done&owner=x`);
    await waitFor(() => expect(r.router.state.location.pathname).toBe('/tasks/done'));
  });

  it("T37: «Xodimlar bo'yicha» — faqat tasks.readAll + xodimlar ro'yxati; o'z sahifasida", async () => {
    const ali = { id: uuid(), name: 'Alibek', role: 'OPERATOR', isActive: true };
    server.use(
      ...createTaskHandlers(),
      http.get(`${API}/users`, () => HttpResponse.json({ items: [ali], nextCursor: null })),
    );
    const { user, router, unmount } = setup(ROUTE, ['tasks.readAll', 'users.readBasic']);
    const tab = await screen.findByRole('link', { name: "Xodimlar bo'yicha" });
    await user.click(tab);
    expect(router.state.location.pathname).toBe('/tasks/team');
    expect(
      await screen.findByRole('heading', { name: "Xodimlar bo'yicha muddati o'tganlar" }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Alibek')).toBeInTheDocument();
    unmount();

    setup(ROUTE, []);
    await screen.findByText("Vazifa yo'q");
    expect(screen.queryByRole('link', { name: "Xodimlar bo'yicha" })).not.toBeInTheDocument();
  });
});

describe('TasksPage: silliq yuklanish', () => {
  it('yuklanayotganda ustunlar shaklidagi skelet (spinner emas), keyin doska', async () => {
    server.use(
      http.get(`${API}/tasks/board`, async () => {
        await delay(50);
        return HttpResponse.json(makeBoard());
      }),
      http.get(`${API}/tasks/counts`, () => HttpResponse.json(makeCounts())),
    );
    setup();
    const skeleton = await screen.findByRole('status', { name: 'Yuklanmoqda…' });
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    // Skelet haqiqiy ustun klasslari bilan: ramka va balandlik bir xil (CLS ≈ 0).
    expect(skeleton.querySelectorAll('.tasks-column')).toHaveLength(3);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(await screen.findByText("Vazifa yo'q")).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Yuklanmoqda…' })).not.toBeInTheDocument();
  });

  it('prefetchTasksBoard sahifa bilan AYNAN bir kalitni to‘ldiradi: ochilganda skelet yo‘q', async () => {
    stateful(makeBoard());
    const queryClient = createTestQueryClient();
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    await prefetchTasksBoard(queryClient);
    renderRoutes([{ path: ROUTE, element: <TasksPage /> }], { route: ROUTE, queryClient });
    expect(screen.getByText("Vazifa yo'q")).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Yuklanmoqda…' })).not.toBeInTheDocument();
  });
});
