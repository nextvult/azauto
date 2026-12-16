import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getCurrentSegment } from '@/app/segmentStore';
import { API, apiErrorOf, delay, http, HttpResponse, makeAdmin, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { getBadge } from './badges';
import { NotificationsPanel } from './components/NotificationsPanel';
import { resetForTests as resetOpener } from './open';
import NotificationsPage from './pages/NotificationsPage';
import { registerNotificationsRealtime } from './realtime';
import { resetForTests as resetSound } from './sound';
import { createNotificationsServer } from './testing/handlers';
import { makeNotification } from './testing/factories';

// Virtual ro'yxat (F.14.2) jsdom'da o'lcham ko'rmaydi: aylantirish oynasiga balandlik beramiz.
const clientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
let offRealtime: (() => void) | null = null;

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => 800,
  });
  offRealtime = registerNotificationsRealtime();
});

afterEach(() => {
  if (clientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', clientHeight);
  offRealtime?.();
  offRealtime = null;
  resetOpener();
  resetSound();
});

function setup(
  items = [makeNotification()],
  badges = { notificationsUnread: items.filter((i) => !i.isRead).length },
  opts: Parameters<typeof createNotificationsServer>[1] = {},
  render: Parameters<typeof renderWithProviders>[1] = {},
) {
  const srv = createNotificationsServer({ items, badges }, opts);
  server.use(...srv.handlers);
  const r = renderWithProviders(<NotificationsPanel />, { route: '/deals', ...render });
  return { ...r, srv };
}

const bell = (count?: number) =>
  screen.findByRole('button', {
    name: count
      ? `Bildirishnomalar: ${count > 99 ? '99+' : count} ta o'qilmagan`
      : 'Bildirishnomalar',
  });

async function openPanel(user: ReturnType<typeof setup>['user'], count?: number) {
  await user.click(await bell(count));
  return screen.findByRole('dialog', { name: 'Bildirishnomalar' });
}

/** Server javobini qo'lda ushlab turish (optimistic holatni javobdan oldin tekshirish uchun). */
function gated() {
  let release!: () => void;
  const g = {
    released: false,
    wait: new Promise<void>((r) => {
      release = r;
    }),
    release: () => {
      g.released = true;
      release();
    },
  };
  return g;
}

const rowOf = (name: string) =>
  screen.getByRole('button', { name: `Ochish: ${name}` }).closest('article')!;

describe('NotificationsPanel (manba 3.5, 3.16.5)', () => {
  it("F.8.2: qo'ng'iroqda o'qilmaganlar soni, oynada ro'yxat: matn, × n, mijoz, vaqt", async () => {
    const a = makeNotification({
      type: 'FORM_SUBMITTED',
      client: { id: 'c1', name: 'Ali Valiyev' },
      count: 3,
    });
    const b = makeNotification({
      type: 'NEW_MESSAGE',
      client: { id: 'c2', name: 'Vali' },
      data: { text: 'Narxi qancha?' },
      isRead: true,
    });
    const { user } = setup([a, b], { notificationsUnread: 1 });

    const dialog = await openPanel(user, 1);
    // Maket `.bild-matn`: «Forma arizasi: **Ali Valiyev** — 5 daqiqa ichida qo'ng'iroq qiling × 3».
    expect(await within(dialog).findByText('Forma arizasi')).toBeInTheDocument();
    expect(rowOf('Ali Valiyev').querySelector('.notif-row__text')).toHaveTextContent(
      "Forma arizasi: Ali Valiyev — 5 daqiqa ichida qo'ng'iroq qiling × 3",
    );
    expect(within(dialog).getByText('× 3')).toBeInTheDocument();
    expect(within(dialog).getByText('Ali Valiyev')).toBeInTheDocument();
    expect(within(dialog).getByText('Narxi qancha?')).toBeInTheDocument();
    // O'qilmagan belgisi faqat birinchisida.
    expect(within(rowOf('Ali Valiyev')).getByText(/O'qilmagan/)).toBeInTheDocument();
    expect(within(rowOf('Vali')).queryByText(/O'qilmagan/)).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
  });

  it('99 dan oshsa «99+» (manba 3.2)', async () => {
    setup([], { notificationsUnread: 120 });
    const button = await bell(120);
    expect(within(button).getByText('99+')).toBeInTheDocument();
  });

  it("o'qilmagan yo'q — qo'ng'iroq baribir ko'rinadigan belgiga ega (bo'sh tugma emas)", async () => {
    setup([], { notificationsUnread: 0 });
    const button = await bell();
    // Bo'sh `<span data-icon>` bilan tugma ko'rinmay qolgan edi (jonli sinov): endi maketdagi SVG belgi.
    const icon = button.querySelector('[data-icon="bell"]');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon?.querySelector('svg path')).not.toBeNull();
    expect(button.textContent?.trim()).toBe('');
    expect(button.querySelector('.ui-badge')).toBeNull();
  });

  it("bo'sh — «Bildirishnoma yo'q»", async () => {
    const { user } = setup([], { notificationsUnread: 0 });
    const dialog = await openPanel(user);
    expect(await within(dialog).findByText("Bildirishnoma yo'q")).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: "Hammasini o'qildi" })).toBeDisabled();
  });

  it('server xatosi — xato matni va qayta urinish', async () => {
    server.use(
      http.get(`${API}/notifications`, () => apiErrorOf('INTERNAL')),
      http.get(`${API}/badges`, () => HttpResponse.json({ notificationsUnread: 0 })),
    );
    const { user } = renderWithProviders(<NotificationsPanel />);
    const dialog = await openPanel(user);
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
  });

  it("«Hammasi» havolasi — `/notifications` sahifasiga o'tadi va panel yopiladi", async () => {
    const { user, router } = setup();
    const panel = await openPanel(user, 1);
    const all = within(panel).getByRole('link', { name: 'Hammasi' });
    expect(all).toHaveAttribute('href', '/notifications');
    await user.click(all);
    expect(router.state.location.pathname).toBe('/notifications');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it("F.5.5: «Ochish» — darhol o'qilgan (optimistic), mijoz kartasiga o'tadi", async () => {
    const n = makeNotification({ type: 'NEW_MESSAGE', client: { id: 'c-77', name: 'Ali' } });
    const srv = createNotificationsServer({ items: [n], badges: { notificationsUnread: 1 } });
    const gate = gated();
    server.use(
      http.post(`${API}/notifications/:id/read`, async () => {
        await gate.wait;
        return new HttpResponse(null, { status: 204 });
      }),
      ...srv.handlers,
    );
    const { user, router } = renderWithProviders(<NotificationsPanel />, { route: '/deals' });
    await openPanel(user, 1);
    await user.click(await screen.findByRole('button', { name: 'Ochish: Ali' }));

    // Server hali javob bermagan: sanoq 0, yangi manzil.
    expect(await bell()).toBeInTheDocument();
    expect(gate.released).toBe(false);
    expect(router.state.location.pathname).toBe('/clients/c-77');
    expect(router.state.location.search).toBe('?open=chat');
    gate.release();
  });

  it('F.5.5: «Ochish» xatosi — rollback va xato matni', async () => {
    const n = makeNotification({ client: { id: 'c1', name: 'Ali' } });
    const { user, srv } = setup(
      [n],
      { notificationsUnread: 1 },
      {
        readError: () => apiErrorOf('NOTIFICATION_NOT_FOUND'),
      },
    );
    await openPanel(user, 1);
    await user.click(await screen.findByRole('button', { name: 'Ochish: Ali' }));

    expect(await screen.findByText('Bildirishnoma topilmadi.')).toBeInTheDocument();
    expect(srv.calls.read).toEqual([n.id]);
    // Sanoq qaytdi.
    expect(await bell(1)).toBeInTheDocument();
  });

  it("«Hammasini o'qildi» — optimistic: hamma qator o'qilgan, sanoq 0", async () => {
    const items = [
      makeNotification({ client: { id: 'c1', name: 'A' } }),
      makeNotification({ client: { id: 'c2', name: 'B' } }),
    ];
    const srv = createNotificationsServer({ items, badges: { notificationsUnread: 2 } });
    const gate = gated();
    server.use(
      http.post(`${API}/notifications/read-all`, async () => {
        await gate.wait;
        return new HttpResponse(null, { status: 204 });
      }),
      ...srv.handlers,
    );
    const { user } = renderWithProviders(<NotificationsPanel />);
    const dialog = await openPanel(user, 2);
    await within(dialog).findByText('A');
    await user.click(within(dialog).getByRole('button', { name: "Hammasini o'qildi" }));

    expect(await bell()).toBeInTheDocument();
    expect(within(dialog).queryByText(/O'qilmagan/)).not.toBeInTheDocument();
    expect(gate.released).toBe(false);
    gate.release();
  });

  it("«Hammasini o'qildi» xatosi — rollback", async () => {
    const items = [makeNotification({ client: { id: 'c1', name: 'A' } })];
    const { user } = setup(
      items,
      { notificationsUnread: 1 },
      {
        readAllError: () => apiErrorOf('INTERNAL'),
      },
    );
    const dialog = await openPanel(user, 1);
    await within(dialog).findByText('A');
    await user.click(within(dialog).getByRole('button', { name: "Hammasini o'qildi" }));
    expect(await bell(1)).toBeInTheDocument();
    expect(within(rowOf('A')).getByText(/O'qilmagan/)).toBeInTheDocument();
  });

  it('3.16.5: boshqa segment bildirishnomasi «Ochish» da segmentni almashtiradi (admin)', async () => {
    const n = makeNotification({ segment: 'WHOLESALE', client: { id: 'c9', name: 'Optomchi' } });
    const { user } = setup(
      [n],
      { notificationsUnread: 1 },
      {},
      {
        user: makeAdmin(),
        segment: 'RETAIL',
      },
    );
    await openPanel(user, 1);
    await user.click(await screen.findByRole('button', { name: 'Ochish: Optomchi' }));
    await waitFor(() => expect(getCurrentSegment()).toBe('WHOLESALE'));
  });

  it("F.5.4: ro'yxat oxiriga yetganda keyingi sahifa", async () => {
    const items = Array.from({ length: 35 }, (_, i) =>
      makeNotification({ client: { id: `c${i}`, name: `Mijoz №${i}` }, isRead: true }),
    );
    const { user, srv } = setup(items, { notificationsUnread: 0 });
    const dialog = await openPanel(user);
    expect(await within(dialog).findByText('Mijoz №34')).toBeInTheDocument();
    expect(srv.calls.list.map((u) => u.searchParams.get('cursor'))).toEqual([null, '30']);
  });
});

describe('Realtime (F.6.2, 3.22.2)', () => {
  it("notification.created → ro'yxat boshiga va toast", async () => {
    const old = makeNotification({ client: { id: 'c1', name: 'Eski' }, isRead: true });
    const { user, socket } = setup([old], { notificationsUnread: 0 });
    const dialog = await openPanel(user);
    await within(dialog).findByText('Eski');

    const fresh = makeNotification({ type: 'COMPLAINT', client: { id: 'c2', name: 'Yangi' } });
    socket.serverEmit('notification.created', fresh);

    expect(await screen.findByText('Yangi shikoyat: Yangi')).toBeInTheDocument();
    const rows = within(dialog).getAllByRole('listitem');
    expect(within(rows[0]!).getByText('Yangi')).toBeInTheDocument();
  });

  it('notification.updated → × n yangilanadi', async () => {
    const n = makeNotification({ client: { id: 'c1', name: 'Ali' } });
    const { user, socket } = setup([n], { notificationsUnread: 1 });
    const dialog = await openPanel(user, 1);
    await within(dialog).findByText('Ali');
    socket.serverEmit('notification.updated', {
      id: n.id,
      count: 2,
      lastAt: new Date().toISOString(),
    });
    expect(await within(dialog).findByText('× 2')).toBeInTheDocument();
  });

  it("notifications.read { ids } — faqat shu qatorlar o'qilgan", async () => {
    const a = makeNotification({ client: { id: 'c1', name: 'A' } });
    const b = makeNotification({ client: { id: 'c2', name: 'B' } });
    const { user, socket } = setup([a, b], { notificationsUnread: 2 });
    const dialog = await openPanel(user, 2);
    await within(dialog).findByText('A');
    socket.serverEmit('notifications.read', { ids: [a.id] });
    await waitFor(() =>
      expect(within(rowOf('A')).queryByText(/O'qilmagan/)).not.toBeInTheDocument(),
    );
    expect(within(rowOf('B')).getByText(/O'qilmagan/)).toBeInTheDocument();
  });

  it("notifications.read { all: true } — hammasi o'qilgan", async () => {
    const a = makeNotification({ client: { id: 'c1', name: 'A' } });
    const b = makeNotification({ client: { id: 'c2', name: 'B' } });
    const { user, socket } = setup([a, b], { notificationsUnread: 2 });
    const dialog = await openPanel(user, 2);
    await within(dialog).findByText('A');
    socket.serverEmit('notifications.read', { all: true });
    await waitFor(() => expect(within(dialog).queryByText(/O'qilmagan/)).not.toBeInTheDocument());
  });

  it("badges.changed → GET /badges qayta so'raladi", async () => {
    const { socket, srv } = setup([], { notificationsUnread: 0 });
    await bell();
    const before = srv.calls.badges;
    srv.state.badges = { ...srv.state.badges, notificationsUnread: 4 };
    socket.serverEmit('badges.changed', { keys: ['notifications'] });
    expect(await bell(4)).toBeInTheDocument();
    expect(srv.calls.badges).toBeGreaterThan(before);
  });
});

describe('getBadge (F.8.2, Sidebar NavItem.badge)', () => {
  function Probe({ useCount }: { useCount: () => number | null }) {
    const count = useCount();
    return <output aria-label="sanoq">{count === null ? "yo'q" : String(count)}</output>;
  }

  it("kalit bo'yicha son; 0 bo'lsa null", async () => {
    server.use(
      http.get(`${API}/badges`, () =>
        HttpResponse.json({ tasksOverdue: 5, conversationsUnread: 0, notificationsUnread: 1 }),
      ),
    );
    renderWithProviders(
      <>
        <Probe useCount={getBadge('tasksOverdue')} />
        <Probe useCount={getBadge('conversationsUnread')} />
      </>,
    );
    const outputs = await screen.findAllByLabelText('sanoq');
    await waitFor(() => expect(outputs[0]).toHaveTextContent('5'));
    expect(outputs[1]).toHaveTextContent("yo'q");
  });
});

describe('/notifications sahifasi', () => {
  it("o'sha ro'yxat to'liq sahifada", async () => {
    const srv = createNotificationsServer({
      items: [makeNotification({ client: { id: 'c1', name: 'Sahifadagi' } })],
      badges: { notificationsUnread: 1 },
    });
    server.use(...srv.handlers);
    renderWithProviders(<NotificationsPage />, { route: '/notifications' });
    expect(await screen.findByRole('button', { name: /o.qildi/i })).toBeInTheDocument();
    expect(await screen.findByText('Sahifadagi')).toBeInTheDocument();
  });
});

describe('NotificationsPanel: silliqlik', () => {
  it("ro'yxat yuklanguncha qator skeleti (spinner emas), keyin bildirishnomalar", async () => {
    const { user } = setup([makeNotification()]);
    server.use(
      http.get(`${API}/notifications`, async () => {
        await delay(50);
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );
    const panel = await openPanel(user, 1);
    const skeleton = await within(panel).findByRole('status', { name: 'Yuklanmoqda…' });
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(within(panel).queryByRole('progressbar')).not.toBeInTheDocument();
    expect(await within(panel).findByText("Bildirishnoma yo'q")).toBeInTheDocument();
  });
});
