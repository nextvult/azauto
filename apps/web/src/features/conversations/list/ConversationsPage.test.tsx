import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useParams } from 'react-router';
import { uuid } from '@/lib/uuid';
import { API, http, HttpResponse, makeAdmin, makeUser, server, setViewportWidth } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { conversationKeys } from '../keys';
import { registerConversationsRealtime } from '../realtime';
import { resetConversationsState } from '../testing/reset';
import { makeConversation, makeMessage } from '../testing/factories';
import {
  conversationCountsHandler,
  conversationsListHandler,
  mockVirtualViewport,
} from '../testing/handlers';
import type { Conversation } from '../types';
import type { ConversationPages } from './cache';
import ConversationsPage from './ConversationsPage';
import NoChatSelected from './NoChatSelected';

function ChatStub() {
  const { id } = useParams();
  return <div data-testid="chat">chat:{id}</div>;
}

const TREE = [
  {
    path: 'inbox',
    element: <ConversationsPage />,
    children: [
      { index: true, element: <NoChatSelected /> },
      { path: ':id', element: <ChatStub /> },
    ],
  },
];

let off: () => void;
let restoreViewport: () => void;
beforeEach(() => {
  // jsdom'da elementlar 0 px: virtual ro'yxat hech narsa chizmaydi.
  restoreViewport = mockVirtualViewport();
  off = registerConversationsRealtime();
});
afterEach(() => {
  off();
  resetConversationsState();
  restoreViewport();
});

type Setup = {
  route?: string;
  pages?: Conversation[][];
  admin?: boolean;
  permissions?: Parameters<typeof renderRoutes>[1] extends infer O
    ? O extends { permissions?: infer P }
      ? P
      : never
    : never;
};

function setup(o: Setup = {}) {
  const list = conversationsListHandler(o.pages ?? [[]]);
  const counts = conversationCountsHandler({ needsReply: 3, unsorted: 2, unread: 5 });
  server.use(list.handler, counts.handler);
  const view = renderRoutes(TREE, {
    route: o.route ?? '/inbox',
    user: o.admin ? makeAdmin() : makeUser(),
    ...(o.permissions ? { permissions: o.permissions } : {}),
  });
  return { ...view, list, counts };
}

const rowOf = (name: string) => screen.getByText(name).closest('[role="listitem"]') as HTMLElement;
const names = () =>
  screen
    .getAllByRole('listitem')
    .map((el) => within(el).getByText(/^Mijoz |^Ali|^Vali|^Sardor/).textContent);

describe('ConversationsPage — ro`yxat (F.8.2)', () => {
  it("qator: mijoz, kanal, oxirgi xabar («Siz:»), o'qilmagan, mas'ul, javob kerak", async () => {
    const a = makeConversation({
      name: 'Ali Karimov',
      unreadCount: 3,
      needsReply: true,
      ownerId: 'o1',
      ownerName: 'Vali',
      channel: 'INSTAGRAM',
      channels: ['INSTAGRAM'],
      lastMessage: { ...makeConversation().lastMessage, preview: 'Narxi qancha?' },
    });
    const b = makeConversation({
      name: 'Sardor',
      lastMessage: {
        ...makeConversation().lastMessage,
        direction: 'OUT',
        authorType: 'USER',
        preview: 'Albatta',
      },
    });
    setup({ pages: [[a, b]] });

    const rowA = within(await screen.findByRole('link', { name: /Ali Karimov/ }));
    expect(rowA.getByText('Instagram')).toBeInTheDocument();
    expect(rowA.getByText('Narxi qancha?')).toBeInTheDocument();
    expect(rowA.getByText('3')).toBeInTheDocument();
    expect(rowA.getByText("Mas'ul: Vali")).toBeInTheDocument();
    expect(rowA.getByText('Javob kerak')).toBeInTheDocument();
    const rowB = within(screen.getByRole('link', { name: /Sardor/ }));
    expect(rowB.getByText('Siz: Albatta')).toBeInTheDocument();
    expect(rowB.getByText("Mas'ulsiz")).toBeInTheDocument();
  });

  it('avatar: xavfli sxemali URL `<img>` ga berilmaydi (bosh harflar), https — rasm', async () => {
    const bad = makeConversation({ name: 'Vali Xss', avatarUrl: "javascript:window.__xss='a'" });
    const ok = makeConversation({ name: 'Ali Rasm', avatarUrl: 'https://cdn.example.uz/a.png' });
    setup({ pages: [[bad, ok]] });
    const badRow = await screen.findByRole('link', { name: /Vali Xss/ });
    expect(badRow.querySelector('img')).toBeNull();
    const okRow = screen.getByRole('link', { name: /Ali Rasm/ });
    expect(okRow.querySelector('img')).toHaveAttribute('src', 'https://cdn.example.uz/a.png');
  });

  it("preview 70 belgigacha qirqiladi; matnsiz xabar turi bilan ko'rsatiladi", async () => {
    const long = makeConversation({
      name: 'Uzun',
      lastMessage: { ...makeConversation().lastMessage, preview: 'a'.repeat(100) },
    });
    const photo = makeConversation({
      name: 'Rasm',
      lastMessage: { ...makeConversation().lastMessage, type: 'IMAGE', preview: null },
    });
    setup({ pages: [[long, photo]] });
    expect(await screen.findByText(`${'a'.repeat(69)}…`)).toBeInTheDocument();
    expect(
      within(screen.getByRole('link', { name: /Rasm/ })).getByText('Rasm', {
        selector: '.conv-item__preview',
      }),
    ).toBeInTheDocument();
  });

  it("birinchi so'rov: segment query'ga qo'lda qo'shilmaydi, standart filtr yuborilmaydi; sonlar tablarda", async () => {
    const { list } = setup({ pages: [[makeConversation({ name: 'Ali' })]] });
    await screen.findByText('Ali');
    const url = list.seen[0]!;
    expect(url.searchParams.get('limit')).toBe('50');
    expect(url.searchParams.has('segment')).toBe(false);
    expect(url.searchParams.has('filter')).toBe(false);
    expect(await screen.findByRole('radio', { name: /Javobsiz/ })).toHaveTextContent('3');
    expect(screen.getByRole('radio', { name: /Yangi/ })).toHaveTextContent('2');
  });

  it("tab tanlansa filtr so'rovga va URL'ga yoziladi", async () => {
    const { list, user, router } = setup({ pages: [[makeConversation({ name: 'Ali' })]] });
    await screen.findByText('Ali');
    await user.click(screen.getByRole('radio', { name: 'Meniki' }));
    await waitFor(() =>
      expect(list.seen.some((u) => u.searchParams.get('filter') === 'MINE')).toBe(true),
    );
    expect(router.state.location.search).toContain('filter=MINE');
    expect(screen.getByRole('radio', { name: 'Meniki' })).toHaveAttribute('aria-checked', 'true');
  });

  it("qidiruv: 2 belgidan kam so'rovga kirmaydi, 2+ belgi debounce bilan `q` bo'lib ketadi", async () => {
    const { list, user } = setup({ pages: [[makeConversation({ name: 'Ali' })]] });
    await screen.findByText('Ali');
    const input = screen.getByLabelText('Qidiruv');
    await user.type(input, 'a');
    await new Promise((r) => setTimeout(r, 350));
    expect(list.seen.every((u) => !u.searchParams.has('q'))).toBe(true);
    await user.type(input, 'li');
    await waitFor(() =>
      expect(list.seen.some((u) => u.searchParams.get('q') === 'ali')).toBe(true),
    );
  });

  it("kanal filtri `channel` ni yuboradi; filtr bo'yicha bo'sh holat va tozalash", async () => {
    const { list, user } = setup({ pages: [[makeConversation({ name: 'Ali' })]] });
    await screen.findByText('Ali');
    server.use(conversationsListHandler([[]]).handler);
    await user.click(screen.getByRole('button', { name: "Qo'shimcha filtrlar" }));
    await user.selectOptions(screen.getByLabelText('Kanal'), 'INSTAGRAM');
    expect(await screen.findByText("Bu filtrlar bo'yicha suhbat topilmadi")).toBeInTheDocument();
    expect(list.seen.length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Filtrlarni tozalash' }));
    expect(screen.queryByRole('button', { name: 'Filtrlarni tozalash' })).not.toBeInTheDocument();
  });

  it("filtr bo'lmasa bo'sh ro'yxat: «Hozircha suhbat yo'q»", async () => {
    setup({ pages: [[]] });
    expect(await screen.findByText("Hozircha suhbat yo'q")).toBeInTheDocument();
  });

  it('server xatosi: xato holati va qayta urinish', async () => {
    server.use(
      http.get(`${API}/conversations`, () =>
        HttpResponse.json({ error: { code: 'INTERNAL', message: 'x' } }, { status: 500 }),
      ),
      conversationCountsHandler().handler,
    );
    const { user } = renderRoutes(TREE, { route: '/inbox', user: makeUser() });
    const retry = await screen.findByRole('button', { name: 'Qayta urinish' }, { timeout: 8000 });
    server.use(conversationsListHandler([[makeConversation({ name: 'Ali' })]]).handler);
    await user.click(retry);
    expect(await screen.findByText('Ali')).toBeInTheDocument();
  }, 15000);

  it("keyingi sahifa: oxirgi qatorlar ko'ringanda `cursor` bilan so'raladi, qatorlar qo'shiladi", async () => {
    const restore = mockVirtualViewport();
    try {
      const p1 = [makeConversation({ name: 'Birinchi' })];
      const p2 = [makeConversation({ name: 'Ikkinchi' })];
      const { list } = setup({ pages: [p1, p2] });
      await screen.findByText('Birinchi');
      expect(await screen.findByText('Ikkinchi')).toBeInTheDocument();
      expect(list.seen.at(-1)!.searchParams.get('cursor')).toBe('cursor-1');
      expect(list.seen).toHaveLength(2);
      expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
    } finally {
      restore();
    }
  });

  it("ro'yxat virtual: 200 qatordan faqat ko'rinadigani chiziladi", async () => {
    const restore = mockVirtualViewport({ width: 400, height: 300 });
    try {
      const rows = Array.from({ length: 200 }, (_, i) => makeConversation({ name: `Mijoz ${i}` }));
      setup({ pages: [rows] });
      await screen.findAllByRole('listitem');
      expect(screen.getAllByRole('listitem').length).toBeLessThan(60);
    } finally {
      restore();
    }
  });
});

describe('ConversationsPage — realtime (F.6.2)', () => {
  it('message.created: qator tepaga chiqadi va oxirgi xabar yangilanadi', async () => {
    const a = makeConversation({ name: 'Ali' });
    const b = makeConversation({ name: 'Vali' });
    const { socket } = setup({ pages: [[b, a]] });
    await screen.findByText('Ali');
    expect(names()).toEqual(['Vali', 'Ali']);

    act(() => {
      socket.serverEmit(
        'message.created',
        makeMessage({
          clientId: a.clientId,
          text: 'Yangi savol',
          occurredAt: '2031-01-01T00:00:00.000Z',
        }),
      );
    });
    await waitFor(() => expect(names()).toEqual(['Ali', 'Vali']));
    expect(within(rowOf('Ali')).getByText('Yangi savol')).toBeInTheDocument();
  });

  it("conversation.updated: o'qilmagan soni oshadi, qator tepaga ko'tariladi, sonlar 2 s dan keyin qayta olinadi", async () => {
    const a = makeConversation({ name: 'Ali' });
    const b = makeConversation({ name: 'Vali' });
    const { socket, counts, queryClient } = setup({ pages: [[b, a]] });
    await screen.findByText('Ali');
    await screen.findByRole('radio', { name: /Javobsiz/ });
    const before = counts.seen.length;
    // Menyu sanog'i (`GET /badges`): server `badges.changed` yubormaydi — shu hodisadan keyin eskiradi.
    const badgesKey = [...conversationKeys.navBadges, 'RETAIL'];
    queryClient.setQueryData(badgesKey, { conversationsUnread: 1 });

    act(() => {
      socket.serverEmit('conversation.updated', {
        ...a,
        starred: undefined,
        presence: undefined,
        unreadCount: 4,
        needsReply: true,
        previousOwnerId: null,
      });
    });
    await waitFor(() => expect(names()).toEqual(['Ali', 'Vali']));
    expect(within(rowOf('Ali')).getByText('4')).toBeInTheDocument();
    expect(counts.seen.length).toBe(before);
    await waitFor(() => expect(counts.seen.length).toBe(before + 1), { timeout: 4000 });
    expect(queryClient.getQueryState(badgesKey)?.isInvalidated).toBe(true);
  });

  it("conversation.updated: operator uchun boshqa xodimning suhbati ro'yxatdan ketadi, admin uchun qoladi", async () => {
    const a = makeConversation({ name: 'Ali', ownerId: null });
    const { socket } = setup({ pages: [[a]] });
    await screen.findByText('Ali');
    act(() => {
      socket.serverEmit('conversation.updated', {
        ...a,
        ownerId: 'boshqa-xodim',
        ownerName: 'Boshqa',
      });
    });
    await waitFor(() => expect(screen.queryByText('Ali')).not.toBeInTheDocument());
  });

  it("conversation.updated: admin ro'yxatida boshqa mas'ulning suhbati qoladi", async () => {
    const a = makeConversation({ name: 'Ali', ownerId: null });
    const { socket } = setup({ pages: [[a]], admin: true });
    await screen.findByText('Ali');
    act(() => {
      socket.serverEmit('conversation.updated', {
        ...a,
        ownerId: 'boshqa-xodim',
        ownerName: 'Boshqa',
      });
    });
    expect(await screen.findByText("Mas'ul: Boshqa")).toBeInTheDocument();
  });

  it("conversation.updated: boshqa segment hodisasi joriy segment ro'yxatiga tegmaydi", async () => {
    const a = makeConversation({ name: 'Ali' });
    const { socket, queryClient } = setup({ pages: [[a]] });
    await screen.findByText('Ali');
    act(() => {
      socket.serverEmit(
        'conversation.updated',
        makeConversation({ name: 'Optomchi', segment: 'WHOLESALE' }),
      );
    });
    expect(screen.queryByText('Optomchi')).not.toBeInTheDocument();
    const cached = queryClient.getQueryData<ConversationPages>(conversationKeys.list('RETAIL', {}));
    expect(cached?.pages[0]?.items).toHaveLength(1);
  });

  it("conversation.removed: qator yo'qoladi", async () => {
    const a = makeConversation({ name: 'Ali' });
    const b = makeConversation({ name: 'Vali' });
    const { socket } = setup({ pages: [[b, a]] });
    await screen.findByText('Ali');
    act(() => socket.serverEmit('conversation.removed', { clientId: a.clientId }));
    await waitFor(() => expect(screen.queryByText('Ali')).not.toBeInTheDocument());
    expect(screen.getByText('Vali')).toBeInTheDocument();
  });

  it("conversation.removed + mergedInto: ochiq suhbat yangisiga yo'naltiriladi", async () => {
    const a = makeConversation({ name: 'Ali' });
    const target = uuid();
    const { socket, router } = setup({ route: `/inbox/${a.clientId}`, pages: [[a]] });
    expect(await screen.findByTestId('chat')).toHaveTextContent(`chat:${a.clientId}`);
    act(() =>
      socket.serverEmit('conversation.removed', { clientId: a.clientId, mergedInto: target }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe(`/inbox/${target}`));
    expect(screen.getByTestId('chat')).toHaveTextContent(`chat:${target}`);
  });

  it("conversation.removed (mergedInto yo'q): ochiq suhbat yopilib ro'yxatga qaytadi; boshqa suhbat ochiq turaveradi", async () => {
    const a = makeConversation({ name: 'Ali' });
    const b = makeConversation({ name: 'Vali' });
    const { socket, router } = setup({ route: `/inbox/${a.clientId}`, pages: [[a, b]] });
    await screen.findByTestId('chat');
    act(() => socket.serverEmit('conversation.removed', { clientId: b.clientId }));
    await waitFor(() => expect(screen.queryByText('Vali')).not.toBeInTheDocument());
    expect(router.state.location.pathname).toBe(`/inbox/${a.clientId}`);
    act(() => socket.serverEmit('conversation.removed', { clientId: a.clientId }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/inbox'));
    expect(await screen.findByText('Suhbatni tanlang')).toBeInTheDocument();
  });

  it("presence.changed: qatorda «Ism ochgan» ko'rinadi, o'zim chiqarib tashlanadi", async () => {
    const a = makeConversation({ name: 'Ali' });
    const user = makeUser();
    server.use(conversationsListHandler([[a]]).handler, conversationCountsHandler().handler);
    const { socket } = renderRoutes(TREE, { route: '/inbox', user });
    await screen.findByText('Ali');
    const future = new Date(Date.now() + 60_000).toISOString();
    act(() =>
      socket.serverEmit('presence.changed', {
        clientId: a.clientId,
        viewers: [
          { userId: uuid(), name: 'Vali', expiresAt: future },
          { userId: user.id, name: 'Men', expiresAt: future },
        ],
        typers: [],
      }),
    );
    expect(await screen.findByText('Vali ochgan')).toBeInTheDocument();
    expect(screen.queryByText(/Men ochgan|Vali, Men/)).not.toBeInTheDocument();
  });
});

describe('ConversationsPage — admin filtri va ruxsat', () => {
  it("admin «Mas'ul» filtrini ko'radi va `ownerId=none` yuboradi; operatorda filtr yo'q", async () => {
    server.use(
      http.get(`${API}/users`, () =>
        HttpResponse.json({
          items: [{ id: uuid(), name: 'Vali', isActive: true }],
          nextCursor: null,
        }),
      ),
    );
    const { list, user } = setup({ pages: [[makeConversation({ name: 'Ali' })]], admin: true });
    await screen.findByText('Ali');
    await user.click(screen.getByRole('button', { name: "Qo'shimcha filtrlar" }));
    await screen.findByRole('option', { name: 'Vali' });
    await user.selectOptions(screen.getByLabelText("Mas'ul"), 'none');
    await waitFor(() =>
      expect(list.seen.some((u) => u.searchParams.get('ownerId') === 'none')).toBe(true),
    );
  });

  it("operator uchun «Mas'ul» filtri ko'rinmaydi", async () => {
    setup({ pages: [[makeConversation({ name: 'Ali' })]] });
    await screen.findByText('Ali');
    expect(screen.queryByLabelText("Mas'ul")).not.toBeInTheDocument();
  });
});

describe('ConversationsPage — telefon (F.14.4)', () => {
  it("≤680 px: `/inbox` da faqat ro'yxat, `/inbox/:id` da faqat chat va «orqaga» havolasi", async () => {
    setViewportWidth(500);
    const a = makeConversation({ name: 'Ali' });
    const first = setup({ pages: [[a]] });
    await screen.findByText('Ali');
    expect(screen.queryByTestId('chat')).not.toBeInTheDocument();
    first.unmount();

    setup({ route: `/inbox/${a.clientId}?filter=MINE`, pages: [[a]] });
    expect(await screen.findByTestId('chat')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: "Suhbatlar ro'yxati" })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: "Suhbatlar ro'yxatiga qaytish" })).toHaveAttribute(
      'href',
      '/inbox?filter=MINE',
    );
    // Chat ochiq: pastki tab panel yashiriladi — yozish paneli ekran pastida to'liq ko'rinadi.
    expect(document.querySelector('.conversations')).toHaveAttribute('data-hide-tabbar');
  });

  it('javob kutish vaqti rangi: 15 daqiqadan — ogohlantirish, 1 soatdan — xavf', async () => {
    const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    const fresh = makeConversation({ name: 'Botir', needsReply: true, lastInboundAt: ago(5) });
    const warn = makeConversation({ name: 'Kamol', needsReply: true, lastInboundAt: ago(20) });
    const late = makeConversation({ name: 'Sardor', needsReply: true, lastInboundAt: ago(90) });
    setup({ pages: [[fresh, warn, late]] });
    const item = async (name: string) =>
      (await screen.findByRole('link', { name: new RegExp(name) })).closest('[role="listitem"]');
    expect(await item('Botir')).not.toHaveAttribute('data-wait');
    expect(await item('Kamol')).toHaveAttribute('data-wait', 'warn');
    expect(await item('Sardor')).toHaveAttribute('data-wait', 'danger');
  });

  it("kompyuterda ro'yxat va chat yonma-yon; havola filtr query'ini saqlaydi", async () => {
    const a = makeConversation({ name: 'Ali' });
    setup({ route: `/inbox/${a.clientId}?filter=MINE`, pages: [[a]] });
    expect(await screen.findByTestId('chat')).toBeInTheDocument();
    const link = await screen.findByRole('link', { name: /Ali/ });
    expect(link).toHaveAttribute('href', `/inbox/${a.clientId}?filter=MINE`);
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(document.querySelector('.conversations')).not.toHaveAttribute('data-hide-tabbar');
  });
});
