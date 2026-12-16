import { screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSession } from '@/auth/authStore';
import { uuid } from '@/lib/uuid';
import {
  API,
  apiError,
  createMockSocket,
  http,
  HttpResponse,
  makeUser,
  server,
  type MockSocket,
} from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeQuickReply } from '../testing/factories';
import { resetConversationsState } from '../testing/reset';
import { registerConversationsRealtime } from '../realtime';
import ChatPane from './ChatPane';
import { registerChatRealtime } from './realtime';
import {
  CLIENT_ID,
  isoAt,
  makeDetail,
  makeTarget,
  msg,
  REASONS,
  resetChatState,
  setupChat,
} from './testing/fixtures';
import type * as ChatApi from './api';
import type { ConversationDetail } from './types';
import { safeFileUrl } from '@/lib/safeUrl';

// jsdom `File` ni Node `fetch` (undici) FormData'da yubora olmaydi (NETWORK) — yuklash API'si
// shu faylda soxtalanadi; so'rov shakli `api.test.ts` da tekshiriladi.
const uploads = vi.hoisted(() => ({ count: 0 }));
vi.mock('./api', async (importOriginal) => {
  const orig = await importOriginal<typeof ChatApi>();
  return {
    ...orig,
    uploadFile: vi.fn((_clientId: string, file: File) => {
      uploads.count++;
      return Promise.resolve({
        id: crypto.randomUUID(),
        name: file.name,
        mime: file.type,
        size: file.size,
        kind: 'IMAGE',
        url: `/f/${file.name}`,
        previewUrl: `/f/p-${file.name}`,
      });
    }),
  };
});

const ME = makeUser({ name: 'Men' });
const OTHER = { id: uuid(), name: 'Bobur' };

let offs: Array<() => void> = [];
beforeEach(() => {
  offs = [registerConversationsRealtime(), registerChatRealtime()];
});
afterEach(() => {
  uploads.count = 0;
  for (const off of offs) off();
  vi.restoreAllMocks();
  resetChatState();
  resetConversationsState();
});

function renderChat(o: { permissions?: string[]; socket?: MockSocket } = {}) {
  const socket = o.socket ?? createMockSocket();
  const r = renderWithProviders(<ChatPane />, {
    route: `/inbox/${CLIENT_ID}`,
    path: '/inbox/:id',
    user: ME,
    socket,
    ...(o.permissions ? { permissions: o.permissions as never } : {}),
  });
  return { ...r, socket };
}

const input = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Xabar matni' });
const bubble = (text: string) => screen.getByRole('article', { name: text });
const emittedOf = (socket: MockSocket, event: string) =>
  socket.emitted.filter(([e]) => e === event).map(([, p]) => p);

async function socketReady(socket: MockSocket) {
  await waitFor(() => expect(socket.listenerCount('message.created')).toBeGreaterThan(0));
}

describe('ChatPane — tarix (2.6.2, F.5.4)', () => {
  it("kun ajratgichlari (Kecha/Bugun) va o'qilmagan chizig'i (2.5.5)", async () => {
    // Kechagi xabarlar aynan 24 soat oldin — kompaniya zonasida har doim «Kecha».
    const history = [
      msg({ text: 'k1', occurredAt: isoAt(24 * 60 + 0.2) }),
      msg({ text: 'k2', occurredAt: isoAt(24 * 60 + 0.1) }),
      msg({ text: 'b1', occurredAt: isoAt(0.3) }),
      msg({ text: 'b2', occurredAt: isoAt(0.2) }),
    ];
    setupChat({ history, detail: makeDetail({ lastReadAt: history[2]!.occurredAt }) });
    renderChat();
    await screen.findByText('b2');
    const seps = screen.getAllByRole('separator').map((e) => e.textContent);
    expect(seps).toEqual(['Kecha', 'Bugun', 'Yangi xabar']);
  });

  it("eski sahifa «Eski xabarlar» bilan `before` kursori orqali yuqoriga qo'shiladi (F.5.4)", async () => {
    const history = Array.from({ length: 60 }, (_, i) =>
      msg({ text: `m${i}`, occurredAt: isoAt(60 - i) }),
    );
    const { state } = setupChat({ history, pageSize: 50 });
    const { user } = renderChat();
    expect(await screen.findByText('m59')).toBeInTheDocument();
    expect(screen.queryByText('m5')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Eski xabarlar' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Eski xabarlar' })).not.toBeInTheDocument(),
    );
    expect(state.messageRequests.at(-1)).toContain(`before=${history[10]!.id}`);
    expect(screen.getAllByRole('article').length).toBeGreaterThan(0);
  });

  it('C-01: tarix suhbatdan oldin kelsa ham (StrictMode) chat pastda ochiladi, eski sahifa o‘zi yuklanmaydi', async () => {
    const history = Array.from({ length: 60 }, (_, i) =>
      msg({ text: `m${i}`, occurredAt: isoAt(60 - i) }),
    );
    const { state } = setupChat({ history, pageSize: 50 });
    // Suhbat ma'lumoti tarixdan keyin keladi: `MessageList` tayyor tarix bilan ulanadi va
    // StrictMode effektlarni o'chirib-qayta yoqadi — virtualizer scroll elementini qayta ulaydi.
    server.use(
      http.get(`${API}/conversations/${CLIENT_ID}`, async () => {
        await new Promise((r) => setTimeout(r, 60));
        return HttpResponse.json(state.detail);
      }),
    );
    const writes: number[] = [];
    // jsdom'da o'lcham yo'q: qator 72 px (virtualizer o'lchaydi), shunda pastki joy 0 dan katta.
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const h = this.classList.contains('chat-row') ? 72 : 0;
      return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: h, width: 0, height: h } as DOMRect;
    });
    const sh = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (
      this: Element,
    ) {
      return this.classList.contains('chat-scroll') ? 5000 : 0;
    });
    const orig = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTo');
    Element.prototype.scrollTo = function (this: Element, o?: ScrollToOptions | number) {
      if (this.classList.contains('chat-scroll') && typeof o === 'object') writes.push(o.top ?? 0);
    };
    try {
      renderWithProviders(
        <StrictMode>
          <ChatPane />
        </StrictMode>,
        { route: `/inbox/${CLIENT_ID}`, path: '/inbox/:id', user: ME },
      );
      expect(await screen.findByText('m59')).toBeInTheDocument();
      await new Promise((r) => setTimeout(r, 50));
      expect(writes.length).toBeGreaterThan(0);
      expect(writes.at(-1)).toBeGreaterThan(0);
      expect(state.messageRequests.some((s) => s.includes('before='))).toBe(false);
    } finally {
      if (orig) Object.defineProperty(Element.prototype, 'scrollTo', orig);
      else delete (Element.prototype as { scrollTo?: unknown }).scrollTo;
      rect.mockRestore();
      sh.mockRestore();
    }
  });

  it("holatlar: ✓ yuborildi, ✓✓ yetkazildi/o'qildi, ✖ sabab bilan, ⚠ uzoq navbatda; izoh va tizim qatori", async () => {
    setupChat({
      history: [
        msg({
          text: 'a1',
          direction: 'OUT',
          authorType: 'USER',
          status: 'SENT',
          occurredAt: isoAt(9),
        }),
        msg({
          text: 'a2',
          direction: 'OUT',
          authorType: 'USER',
          status: 'DELIVERED',
          occurredAt: isoAt(8),
        }),
        msg({
          text: 'a3',
          direction: 'OUT',
          authorType: 'USER',
          status: 'READ',
          occurredAt: isoAt(7),
        }),
        msg({
          text: 'a4',
          direction: 'OUT',
          authorType: 'USER',
          status: 'FAILED',
          failReason: 'WINDOW_EXPIRED',
          occurredAt: isoAt(6),
        }),
        msg({
          text: 'a5',
          direction: 'OUT',
          authorType: 'AUTO',
          status: 'QUEUED',
          occurredAt: isoAt(5),
        }),
        msg({
          text: 'izoh',
          direction: 'INTERNAL',
          type: 'NOTE',
          authorType: 'USER',
          author: OTHER,
          occurredAt: isoAt(4),
        }),
        msg({
          text: 'server matni',
          type: 'EVENT',
          authorType: 'SYSTEM',
          direction: 'INTERNAL',
          payload: {
            code: 'FORM_SUBMITTED',
            params: { leadSourceName: 'Sayt', fields: [{ label: 'Ism', value: 'Ali' }] },
          },
          occurredAt: isoAt(3),
        }),
      ],
    });
    renderChat();
    await screen.findByText('a1');
    expect(within(bubble('a1')).getByText(/yuborildi/)).toBeInTheDocument();
    expect(within(bubble('a2')).getByText(/yetkazildi/)).toBeInTheDocument();
    expect(within(bubble('a3')).getByText(/o'qildi/)).toBeInTheDocument();
    expect(within(bubble('a4')).getByRole('alert')).toHaveTextContent('24 soatlik oyna yopilgan');
    expect(within(bubble('a5')).getByText(/yetib bormagan bo'lishi mumkin/)).toBeInTheDocument();
    expect(bubble('a5')).toHaveAttribute('data-kind', 'out');
    expect(bubble('izoh')).toHaveAttribute('data-kind', 'note');
    expect(screen.getByText('Yangi ariza: Sayt')).toBeInTheDocument();
    expect(screen.getByText('Ism: Ali')).toBeInTheDocument();
  });

  it('serverda FAILED xabar — «Qayta yuborish» `POST /messages/:id/resend`', async () => {
    const failed = msg({
      text: 'x',
      direction: 'OUT',
      authorType: 'USER',
      status: 'FAILED',
      failReason: 'NETWORK_ERROR',
    });
    setupChat({ history: [failed] });
    const resent = vi.fn();
    server.use(
      http.post(`${API}/messages/${failed.id}/resend`, async ({ request }) => {
        resent(await request.json());
        return HttpResponse.json({
          ...failed,
          status: 'QUEUED',
          failReason: null,
          occurredAt: new Date().toISOString(),
        });
      }),
    );
    const { user } = renderChat();
    await screen.findByText('x');
    await user.click(within(bubble('x')).getByRole('button', { name: 'Qayta yuborish' }));
    await waitFor(() => expect(within(bubble('x')).getByText(/yuborilmoqda/)).toBeInTheDocument());
    expect(resent).toHaveBeenCalledWith({});
  });

  it('C-07: suhbat topilmasa (404) — «Suhbat topilmadi» va ro‘yxatga qaytish, «Qayta urinish» yo‘q', async () => {
    server.use(
      http.get(`${API}/conversations/${CLIENT_ID}`, () => apiError(404, 'CLIENT_NOT_FOUND')),
    );
    renderChat();
    expect(await screen.findByText('Suhbat topilmadi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Suhbatlar ro‘yxatiga' })).toHaveAttribute(
      'href',
      '/inbox',
    );
    expect(screen.queryByRole('button', { name: /qayta/i })).not.toBeInTheDocument();
  });

  it('suhbat yuklanmasa (500) xato holati va «Qayta urinish»', async () => {
    server.use(http.get(`${API}/conversations/${CLIENT_ID}`, () => apiError(500, 'INTERNAL')));
    renderChat();
    expect(await screen.findByRole('button', { name: /qayta/i })).toBeInTheDocument();
  });
});

describe('ChatPane — yuborish (2.7, F.5.5)', () => {
  it('optimistic: darhol «yuborilmoqda», javobdan keyin ✓; Idempotency-Key = clientMessageId', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { state } = setupChat({
      me: { id: ME.id, name: ME.name },
      onSend: async () => {
        await gate;
        return undefined;
      },
    });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");

    await user.type(input(), 'Salom');
    await user.keyboard('{Enter}');
    expect(input().value).toBe('');
    expect(within(bubble('Salom')).getByText(/yuborilmoqda/)).toBeInTheDocument();

    release();
    await waitFor(() => expect(within(bubble('Salom')).getByText(/yuborildi/)).toBeInTheDocument());
    expect(screen.getAllByText('Salom')).toHaveLength(1);
    const [sent] = state.sent;
    expect(sent!.idempotencyKey).toBe(sent!.body.clientMessageId);
    expect(sent!.body).toMatchObject({
      mode: 'MESSAGE',
      text: 'Salom',
      expectedOwnerId: null,
      target: { channel: 'TELEGRAM', identityId: makeTarget().identityId },
    });
  });

  it('Shift+Enter yangi qator, Enter yuboradi', async () => {
    const { state } = setupChat({});
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.type(input(), 'bir{Shift>}{Enter}{/Shift}ikki');
    expect(input().value).toBe('bir\nikki');
    expect(state.sent).toHaveLength(0);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(state.sent).toHaveLength(1));
    expect(state.sent[0]!.body.text).toBe('bir\nikki');
  });

  it("tarmoq xatosi: ✖ va «Qayta yuborish» — o'sha clientMessageId bilan", async () => {
    let fail = true;
    const { state } = setupChat({
      me: { id: ME.id, name: ME.name },
      onSend: () => (fail ? apiError(503, 'INTERNAL') : undefined),
    });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.type(input(), 'Salom{Enter}');
    const failed = await screen.findByRole('alert');
    expect(failed).toHaveTextContent('yuborilmadi');

    fail = false;
    await user.click(within(bubble('Salom')).getByRole('button', { name: 'Qayta yuborish' }));
    await waitFor(() => expect(within(bubble('Salom')).getByText(/yuborildi/)).toBeInTheDocument());
    expect(state.sent).toHaveLength(2);
    expect(state.sent[1]!.body.clientMessageId).toBe(state.sent[0]!.body.clientMessageId);
    expect(screen.getAllByText('Salom')).toHaveLength(1);
  });

  it("409 MESSAGE_CLIENT_TAKEN: xabar yo'q, matn maydonga qaytadi, ism bilan xabar", async () => {
    setupChat({
      onSend: () =>
        apiError(409, 'MESSAGE_CLIENT_TAKEN', { ownerId: OTHER.id, ownerName: OTHER.name }),
    });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.type(input(), 'Salom{Enter}');
    expect(await screen.findByText(/Mijozni Bobur oldi/)).toBeInTheDocument();
    expect(input().value).toBe('Salom');
    expect(screen.queryByRole('article', { name: 'Salom' })).not.toBeInTheDocument();
  });

  it("400 xato (masalan kanal mavjud emas): matn qaytadi va xato ko'rsatiladi", async () => {
    setupChat({ onSend: () => apiError(409, 'MESSAGE_CHANNEL_UNAVAILABLE') });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.type(input(), 'Salom{Enter}');
    await waitFor(() => expect(input().value).toBe('Salom'));
    expect(screen.queryByRole('article', { name: 'Salom' })).not.toBeInTheDocument();
  });
});

describe('ChatPane — realtime (F.6.2: message.created / message.updated)', () => {
  it("client.updated (ism): sarlavha yangi ismni ko'rsatadi, xabarlar qayta olinmaydi", async () => {
    const { state } = setupChat({ history: [msg({ text: 'salom', occurredAt: isoAt(5) })] });
    const { socket } = renderChat();
    await screen.findByText('salom');
    await socketReady(socket);
    const old = state.detail.client.name ?? '';
    expect(screen.getByRole('heading', { name: old })).toBeInTheDocument();
    const before = state.messageRequests.length;

    // Ismga tegmaydigan o'zgarish — e'tiborsiz.
    state.detail = { ...state.detail, client: { ...state.detail.client, name: 'Yangi Ism' } };
    socket.serverEmit('client.updated', { clientId: CLIENT_ID, fields: ['region'] });
    await new Promise((res) => setTimeout(res, 20));
    expect(screen.getByRole('heading', { name: old })).toBeInTheDocument();

    socket.serverEmit('client.updated', { clientId: CLIENT_ID, fields: ['name'] });
    expect(await screen.findByRole('heading', { name: 'Yangi Ism' })).toBeInTheDocument();
    expect(state.messageRequests.length).toBe(before);
  });

  it("o'z xabarimning socket nusxasi javobdan oldin kelsa ham bitta bo'lib qoladi", async () => {
    const socket = createMockSocket();
    const { state, toMessage } = setupChat({
      me: { id: ME.id, name: ME.name },
      onSend: (body) => {
        const m = toMessage(body);
        state.history.push(m);
        socket.serverEmit('message.created', m);
        return HttpResponse.json({ messages: [m] }, { status: 201 });
      },
    });
    const r = renderChat({ socket });
    await screen.findByText("Hali xabar yo'q");
    await socketReady(socket);
    await r.user.type(input(), 'Salom{Enter}');
    await waitFor(() => expect(within(bubble('Salom')).getByText(/yuborildi/)).toBeInTheDocument());
    // Takroriy hodisa (qayta ulanish) ham ikkinchi nusxa qo'shmaydi.
    socket.serverEmit('message.created', state.history.at(-1));
    await new Promise((res) => setTimeout(res, 20));
    expect(screen.getAllByText('Salom')).toHaveLength(1);
  });

  it("mijozning yangi xabari darhol qo'shiladi, takrori qo'shilmaydi; holat yangilanishi qo'llanadi; o'qildi so'raladi", async () => {
    const out = msg({
      text: 'meniki',
      direction: 'OUT',
      authorType: 'USER',
      status: 'SENT',
      occurredAt: isoAt(5),
    });
    const { state } = setupChat({ history: [out] });
    const { socket } = renderChat();
    await screen.findByText('meniki');
    await socketReady(socket);
    await waitFor(() => expect(state.reads).toBe(1));

    const incoming = msg({ text: 'Yangi savol', occurredAt: new Date().toISOString() });
    socket.serverEmit('message.created', incoming);
    socket.serverEmit('message.created', incoming);
    expect(await screen.findByText('Yangi savol')).toBeInTheDocument();
    expect(screen.getAllByText('Yangi savol')).toHaveLength(1);

    socket.serverEmit('message.updated', {
      clientId: CLIENT_ID,
      messageId: out.id,
      changes: { status: 'DELIVERED', deliveredAt: new Date().toISOString() },
    });
    await waitFor(() =>
      expect(within(bubble('meniki')).getByText(/yetkazildi/)).toBeInTheDocument(),
    );
    // Status orqaga ketmaydi (2.3.5).
    socket.serverEmit('message.updated', {
      clientId: CLIENT_ID,
      messageId: out.id,
      changes: { status: 'SENT' },
    });
    await new Promise((res) => setTimeout(res, 20));
    expect(within(bubble('meniki')).getByText(/yetkazildi/)).toBeInTheDocument();

    // Yangi kiruvchi xabar — o'qildi qayta (throttle 2 s dan keyin).
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5_000);
    socket.serverEmit(
      'message.created',
      msg({ text: 'Yana', occurredAt: new Date().toISOString() }),
    );
    await waitFor(() => expect(state.reads).toBe(2));
  });

  it('boshqa mijozning hodisasi bu chatga tushmaydi', async () => {
    setupChat({ history: [msg({ text: 'bor' })] });
    const { socket } = renderChat();
    await screen.findByText('bor');
    await socketReady(socket);
    socket.serverEmit('message.created', msg({ clientId: uuid(), text: 'begona' }));
    await new Promise((res) => setTimeout(res, 20));
    expect(screen.queryByText('begona')).not.toBeInTheDocument();
  });

  it("fayl tayyor bo'lsa (url socketda yo'q) xabar `around` bilan qayta olinadi", async () => {
    const file = {
      id: uuid(),
      name: 'r.png',
      mime: 'image/png',
      size: 10,
      kind: 'IMAGE',
      status: 'PENDING' as const,
      url: null,
      previewUrl: null,
      width: null,
      height: null,
      durationSec: null,
    };
    const m = msg({ text: null, type: 'IMAGE', file });
    const { state } = setupChat({ history: [m] });
    const { socket } = renderChat();
    expect(await screen.findByText('Fayl tayyorlanmoqda…')).toBeInTheDocument();
    await socketReady(socket);
    state.history[0] = {
      ...m,
      file: { ...file, status: 'READY', url: '/f/r.png', previewUrl: '/f/p.png' },
    };
    socket.serverEmit('message.updated', {
      clientId: CLIENT_ID,
      messageId: m.id,
      changes: { file: { id: file.id, status: 'READY' } },
    });
    expect(await screen.findByRole('img', { name: 'r.png' })).toHaveAttribute('src', '/f/p.png');
    expect(state.messageRequests.some((q) => q.includes(`around=${m.id}`))).toBe(true);
  });
});

describe('ChatPane — fayl havolasi xavfsizligi (X-6)', () => {
  const fileOf = (url: string, mime = 'application/pdf') => ({
    id: uuid(),
    name: 'hujjat.pdf',
    mime,
    size: 10,
    kind: 'FILE',
    status: 'READY' as const,
    url,
    previewUrl: null,
    width: null,
    height: null,
    durationSec: null,
  });

  it('safeFileUrl: faqat http(s), blob va nisbiy yo‘l', () => {
    expect(safeFileUrl('https://cdn.test/a.pdf')).toBe('https://cdn.test/a.pdf');
    expect(safeFileUrl('/f/a.pdf')).toBe('/f/a.pdf');
    expect(safeFileUrl('blob:http://x/1')).toBe('blob:http://x/1');
    expect(safeFileUrl('javascript:alert(1)')).toBeNull();
    expect(safeFileUrl('data:text/html,<b>x</b>')).toBeNull();
    expect(safeFileUrl('data:image/png;base64,AAA')).toBeNull();
    expect(safeFileUrl('//evil.test/a')).toBeNull();
    expect(safeFileUrl('java\tscript:alert(1)')).toBeNull();
  });

  it('`javascript:` havolali fayl — havola yo‘q, faqat nom; xavfsizi — havola', async () => {
    setupChat({
      history: [
        msg({ text: null, type: 'FILE', file: fileOf('javascript:alert(1)') }),
        msg({ text: null, type: 'FILE', file: { ...fileOf('/f/ok.pdf'), name: 'ok.pdf' } }),
      ],
    });
    renderChat();
    expect(await screen.findByText(/hujjat\.pdf/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /hujjat\.pdf/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ok\.pdf/ })).toHaveAttribute('href', '/f/ok.pdf');
  });
});

describe('ChatPane — fayllar (2.11.3, 2.7.1)', () => {
  it("limitdan katta va taqiqlangan fayl yuklanmaydi; ruxsat etilgani yuklanadi, ko'rinadi va yuboriladi", async () => {
    const { state } = setupChat({
      detail: makeDetail({
        compose: { ...makeDetail().compose, targets: [makeTarget({ maxFileBytes: 1000 })] },
      }),
    });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    const picker = screen.getByLabelText('Fayl tanlash');

    await user.upload(picker, new File(['x'.repeat(2000)], 'katta.png', { type: 'image/png' }));
    expect(await screen.findByText(/katta\.png: fayl juda katta/)).toBeInTheDocument();
    await user.upload(picker, new File(['x'], 'virus.exe', { type: 'application/octet-stream' }));
    expect(await screen.findByText(/virus\.exe: bu turdagi fayl taqiqlangan/)).toBeInTheDocument();
    expect(uploads.count).toBe(0);

    await user.upload(picker, new File(['x'], 'rasm.png', { type: 'image/png' }));
    const list = await screen.findByRole('list', { name: 'Biriktirilgan fayllar' });
    expect(await within(list).findByRole('img', { name: 'rasm.png' })).toBeInTheDocument();
    expect(uploads.count).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Yuborish' }));
    await waitFor(() => expect(state.sent).toHaveLength(1));
    expect(state.sent[0]!.body.fileIds).toHaveLength(1);
    expect(state.sent[0]!.body.text).toBeUndefined();
  });

  it("bir yo'la bir nechta fayl: hammasi «yuklandi» bo'ladi va bitta yuborishda ketadi", async () => {
    // TanStack `mutate(…, { onSuccess })` callback'i faqat oxirgi chaqiruvda ishlaydi — oldingi
    // fayllar «yuklanmoqda»da qolib, yuborish bloklanardi (brauzerda topilgan xato).
    const { state } = setupChat({});
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.upload(screen.getByLabelText('Fayl tanlash'), [
      new File(['a'], 'a.png', { type: 'image/png' }),
      new File(['b'], 'b.png', { type: 'image/png' }),
    ]);
    const list = await screen.findByRole('list', { name: 'Biriktirilgan fayllar' });
    expect(await within(list).findByRole('img', { name: 'a.png' })).toBeInTheDocument();
    expect(await within(list).findByRole('img', { name: 'b.png' })).toBeInTheDocument();
    expect(uploads.count).toBe(2);

    await user.click(screen.getByRole('button', { name: 'Yuborish' }));
    await waitFor(() => expect(state.sent).toHaveLength(1));
    expect(state.sent[0]!.body.fileIds).toHaveLength(2);
  });

  it('kanal turni qabul qilmasa — rad etiladi', async () => {
    const t = makeTarget();
    setupChat({
      detail: makeDetail({
        compose: {
          ...makeDetail().compose,
          targets: [{ ...t, supports: { ...t.supports, video: false } }],
        },
      }),
    });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.upload(
      screen.getByLabelText('Fayl tanlash'),
      new File(['x'], 'v.mp4', { type: 'video/mp4' }),
    );
    expect(await screen.findByText(/v\.mp4: tanlangan kanal/)).toBeInTheDocument();
    expect(uploads.count).toBe(0);
  });
});

describe('ChatPane — ichki izoh, @mention, javob, tayyor javob (2.9, 2.12)', () => {
  it("izoh rejimi: @ bilan xodim tanlanadi, `mentions` va `mode: NOTE` yuboriladi, kanal yo'q", async () => {
    const aziz = { id: uuid(), name: 'Aziz', role: 'OPERATOR', isActive: true };
    server.use(
      http.get(`${API}/users`, () =>
        HttpResponse.json({
          items: [aziz, { id: ME.id, name: ME.name, role: 'OPERATOR', isActive: true }],
          nextCursor: null,
        }),
      ),
    );
    const { state } = setupChat({});
    const { user } = renderChat({ permissions: ['users.readBasic'] });
    await screen.findByText("Hali xabar yo'q");

    await user.click(screen.getByRole('button', { name: 'Izoh' }));
    expect(screen.getAllByText(/Ichki izoh — mijoz ko'rmaydi/).length).toBeGreaterThan(0);
    await user.type(input(), 'Qarang @Az');
    const option = await screen.findByRole('option', { name: '@Aziz' });
    expect(screen.queryByRole('option', { name: `@${ME.name}` })).not.toBeInTheDocument();
    expect(option).toBeInTheDocument();
    await user.keyboard('{Enter}');
    expect(input().value).toBe('Qarang @Aziz ');
    await user.type(input(), 'tez{Enter}');

    await waitFor(() => expect(state.sent).toHaveLength(1));
    const body = state.sent[0]!.body;
    expect(body).toMatchObject({ mode: 'NOTE', text: 'Qarang @Aziz tez', mentions: [aziz.id] });
    expect(body.target).toBeUndefined();
  });

  it("@mention: ism-familiya (bo'sh joy bilan) yozib topiladi; mos xodim qolmasa ro'yxat yopiladi", async () => {
    const op = { id: uuid(), name: 'T3 Operator', role: 'OPERATOR', isActive: true };
    server.use(
      http.get(`${API}/users`, () => HttpResponse.json({ items: [op], nextCursor: null })),
    );
    setupChat({});
    const { user } = renderChat({ permissions: ['users.readBasic'] });
    await screen.findByText("Hali xabar yo'q");
    await user.click(screen.getByRole('button', { name: 'Izoh' }));
    await user.type(input(), '@T3 Op');
    expect(await screen.findByRole('option', { name: '@T3 Operator' })).toBeInTheDocument();
    await user.type(input(), 'x');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('admin izohi tugmasi faqat `messages.adminNotes` bilan', async () => {
    setupChat({});
    renderChat({ permissions: [] });
    await screen.findByText("Hali xabar yo'q");
    expect(screen.queryByRole('button', { name: 'Admin izohi' })).not.toBeInTheDocument();
  });

  it("javob berish: iqtibos ko'rinadi va `replyToId` yuboriladi", async () => {
    const q = msg({ text: 'Narxi qancha?' });
    const { state } = setupChat({ history: [q] });
    const { user } = renderChat();
    await screen.findByText('Narxi qancha?');
    await user.click(
      within(bubble('Narxi qancha?')).getByRole('button', { name: 'Xabar amallari' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Javob berish' }));
    expect(screen.getByText(/Ali Valiyev: Narxi qancha\?/)).toBeInTheDocument();
    // Jonli sinov: menyu yopilgach fokus `body`da qolardi — darhol yozish mumkin bo'lsin.
    await waitFor(() => expect(input()).toHaveFocus());
    await user.type(input(), '100 ming{Enter}');
    await waitFor(() => expect(state.sent).toHaveLength(1));
    expect(state.sent[0]!.body.replyToId).toBe(q.id);
    expect(screen.queryByText(/Ali Valiyev: Narxi/)).not.toBeInTheDocument();
  });

  it("«/» — tayyor javob tanlanadi, o'zgaruvchilar to'ldirilgan matn qo'yiladi, `templateId` yuboriladi", async () => {
    const tpl = makeQuickReply({ command: 'salom', name: 'Salomlashish' });
    const rendered = vi.fn();
    server.use(
      http.get(`${API}/templates`, () => HttpResponse.json({ items: [tpl] })),
      http.post(`${API}/templates/${tpl.id}/render`, async ({ request }) => {
        rendered(await request.json());
        return HttpResponse.json({
          text: 'Assalomu alaykum, Ali!',
          locale: 'uz',
          missing: ['order'],
        });
      }),
    );
    const { state } = setupChat({});
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");

    await user.type(input(), '/sa');
    await screen.findByRole('option', { name: '/salom Salomlashish' });
    await user.keyboard('{Enter}');
    await waitFor(() => expect(input().value).toBe('Assalomu alaykum, Ali!'));
    expect(rendered).toHaveBeenCalledWith({ clientId: CLIENT_ID });
    expect(await screen.findByText(/To'ldirilmagan maydonlar: order/)).toBeInTheDocument();
    expect(state.sent).toHaveLength(0);

    await user.keyboard('{Enter}');
    await waitFor(() => expect(state.sent).toHaveLength(1));
    expect(state.sent[0]!.body).toMatchObject({
      text: 'Assalomu alaykum, Ali!',
      templateId: tpl.id,
    });
  });

  it("«/» tugmasi ro'yxatni ochadi, Esc yopadi", async () => {
    server.use(http.get(`${API}/templates`, () => HttpResponse.json({ items: [] })));
    setupChat({});
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.click(screen.getByRole('button', { name: 'Tayyor javoblar' }));
    expect(await screen.findByText("Mos tayyor javob yo'q")).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });
});

describe("ChatPane — qoralama va o'qildi (2.13, 2.5.5)", () => {
  it('chat yopilganda qoralama serverga saqlanadi va qaytib kelganda tiklanadi', async () => {
    const { state } = setupChat({});
    const first = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await first.user.type(input(), 'Yarim xabar');
    first.unmount();
    await waitFor(() =>
      expect(state.drafts.at(-1)?.body).toMatchObject({ text: 'Yarim xabar', mode: 'MESSAGE' }),
    );

    renderChat();
    await screen.findByText("Hali xabar yo'q");
    expect(input().value).toBe('Yarim xabar');
  });

  it("tiklangan qoralamada kursor matn oxirida; o'zgarmagan qoralama qayta PUT qilinmaydi", async () => {
    const { state } = setupChat({
      detail: makeDetail({
        draft: { mode: 'NOTE', text: 'Telefondan', replyToId: null, fileIds: [], targetKey: null },
      }),
    });
    renderChat();
    await screen.findByText("Hali xabar yo'q");
    expect(input().selectionStart).toBe('Telefondan'.length);
    expect(input().selectionEnd).toBe('Telefondan'.length);
    await new Promise((r) => setTimeout(r, 1300));
    expect(state.drafts).toHaveLength(0);
  });

  it("«/» bilan boshlangan qoralama: ro'yxat maydon fokuslanmaguncha ochilmaydi", async () => {
    setupChat({
      detail: makeDetail({
        draft: { mode: 'MESSAGE', text: '/sal', replyToId: null, fileIds: [], targetKey: null },
      }),
    });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    expect(input().value).toBe('/sal');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.click(input());
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
    await user.tab();
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('T5: chiqishdan keyin (sessiya tugagan) chat yopilsa qoralama yuborilmaydi', async () => {
    const { state } = setupChat({});
    const first = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await first.user.type(input(), 'Chiqib ketgan xodim matni');
    clearSession();
    first.unmount();
    await new Promise((r) => setTimeout(r, 50));
    expect(state.drafts).toHaveLength(0);
  });

  it("serverdagi qoralama (boshqa qurilma) ochilganda maydonga qo'yiladi; 1 s dan keyin PUT", async () => {
    const { state } = setupChat({
      detail: makeDetail({
        draft: { mode: 'NOTE', text: 'Telefondan', replyToId: null, fileIds: [], targetKey: null },
      }),
    });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    expect(input().value).toBe('Telefondan');
    expect(screen.getByRole('button', { name: 'Izoh' })).toHaveAttribute('aria-pressed', 'true');
    await user.type(input(), '!');
    await waitFor(() => expect(state.drafts).toHaveLength(1), { timeout: 2500 });
    expect(state.drafts[0]!.body).toMatchObject({ text: 'Telefondan!', mode: 'NOTE' });
  });

  it('C-02: sahifa yopilsa (F5, `pagehide`) qoralama 1 s kutmasdan darhol saqlanadi', async () => {
    const { state } = setupChat({});
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.type(input(), 'Tez F5');
    expect(state.drafts).toHaveLength(0);
    window.dispatchEvent(new Event('pagehide'));
    await waitFor(() => expect(state.drafts).toHaveLength(1), { timeout: 500 });
    expect(state.drafts[0]!.body).toMatchObject({ text: 'Tez F5', mode: 'MESSAGE' });
  });

  it('chat ochilganda `POST …/read` chaqiriladi', async () => {
    const { state } = setupChat({ history: [msg({ text: 'salom' })] });
    renderChat();
    await screen.findByText('salom');
    await waitFor(() => expect(state.reads).toBe(1));
  });

  it("B-15: chat darhol qayta mount bo'lsa (karta skeleti → karta) `read` ikkinchi marta ketmaydi", async () => {
    const { state } = setupChat({ history: [msg({ text: 'salom' })] });
    const first = renderChat();
    await screen.findByText('salom');
    await waitFor(() => expect(state.reads).toBe(1));
    first.unmount();
    renderChat();
    await screen.findByText('salom');
    await new Promise((r) => setTimeout(r, 50));
    expect(state.reads).toBe(1);
  });
});

describe('ChatPane — aralashuv sababi (2.8)', () => {
  const withOwner = (over: Partial<ConversationDetail['compose']['reason']> = {}) =>
    makeDetail({
      owner: OTHER,
      compose: {
        ...makeDetail().compose,
        owner: OTHER,
        reason: { required: true, givenToday: false, ...over },
        reasons: REASONS,
      },
    });

  it("kerak va bugun berilmagan: yuborishdan oldin oyna; sabab bilan yuboriladi, keyingisida so'ralmaydi", async () => {
    const { state } = setupChat({ detail: withOwner() });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.type(input(), 'Salom{Enter}');

    const dialog = await screen.findByRole('dialog', { name: /Bobur mijoziga yozyapsiz/ });
    expect(state.sent).toHaveLength(0);
    // Izoh majburiy sabab.
    await user.selectOptions(within(dialog).getByRole('combobox'), 'OTHER');
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    expect(within(dialog).getByText('Bu sabab uchun izoh majburiy')).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByRole('combobox'), 'OWNER_AWAY');
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    await waitFor(() => expect(state.sent).toHaveLength(1));
    expect(state.sent[0]!.body).toMatchObject({
      interventionReason: { code: 'OWNER_AWAY' },
      expectedOwnerId: OTHER.id,
    });

    await user.type(input(), 'Yana{Enter}');
    await waitFor(() => expect(state.sent).toHaveLength(2));
    expect(state.sent[1]!.body.interventionReason).toBeUndefined();
  });

  it("bugun berilgan yoki kerak emas — oyna chiqmaydi; izoh rejimida ham so'ralmaydi", async () => {
    const { state } = setupChat({ detail: withOwner({ givenToday: true }) });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.type(input(), 'Salom{Enter}');
    await waitFor(() => expect(state.sent).toHaveLength(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("izoh rejimida sabab so'ralmaydi (2.8.1: faqat mijozga yozish)", async () => {
    const { state } = setupChat({ detail: withOwner() });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.click(screen.getByRole('button', { name: 'Izoh' }));
    await user.type(input(), 'ichki{Enter}');
    await waitFor(() => expect(state.sent).toHaveLength(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("server 409 MESSAGE_REASON_REQUIRED qaytarsa: oyna, so'ng o'sha clientMessageId bilan qayta", async () => {
    const { state } = setupChat({
      onSend: (body) =>
        body.interventionReason
          ? undefined
          : apiError(409, 'MESSAGE_REASON_REQUIRED', {
              ownerId: OTHER.id,
              ownerName: OTHER.name,
              reasons: REASONS,
            }),
    });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.type(input(), 'Salom{Enter}');
    const dialog = await screen.findByRole('dialog', { name: /Bobur/ });
    await user.selectOptions(within(dialog).getByRole('combobox'), 'OWNER_AWAY');
    await user.click(within(dialog).getByRole('button', { name: 'Davom etish' }));
    await waitFor(() => expect(state.sent).toHaveLength(2));
    expect(state.sent[1]!.body.clientMessageId).toBe(state.sent[0]!.body.clientMessageId);
    expect(state.sent[1]!.body.interventionReason).toEqual({ code: 'OWNER_AWAY' });
  });

  it('oyna bekor qilinsa matn maydonga qaytadi', async () => {
    setupChat({ detail: withOwner() });
    const { user } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await user.type(input(), 'Salom{Enter}');
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(input().value).toBe('Salom'));
  });
});

describe('ChatPane — «yozyapti» (2.14.1)', () => {
  it("ketma-ket yozishda `typing: true` ko'pi bilan 3 s da bir marta, yuborilganda `false`", async () => {
    setupChat({});
    const { user, socket } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await waitFor(() =>
      expect(emittedOf(socket, 'conversation.join')).toContainEqual({ clientId: CLIENT_ID }),
    );
    await user.type(input(), 'Assalomu');
    expect(emittedOf(socket, 'presence.typing')).toEqual([{ clientId: CLIENT_ID, typing: true }]);

    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_100);
    await user.type(input(), '!');
    expect(emittedOf(socket, 'presence.typing')).toHaveLength(2);

    await user.keyboard('{Enter}');
    expect(emittedOf(socket, 'presence.typing').at(-1)).toEqual({
      clientId: CLIENT_ID,
      typing: false,
    });
  });

  it("boshqa xodim yozayotgani ko'rsatiladi", async () => {
    setupChat({});
    const { socket } = renderChat();
    await screen.findByText("Hali xabar yo'q");
    await socketReady(socket);
    const entry = {
      userId: OTHER.id,
      name: OTHER.name,
      expiresAt: new Date(Date.now() + 10_000).toISOString(),
    };
    socket.serverEmit('presence.changed', {
      clientId: CLIENT_ID,
      viewers: [entry],
      typers: [entry],
    });
    expect(await screen.findByText(/Bobur/)).toBeInTheDocument();
  });
});

describe('ChatPane — sarlavha (manba 2.1)', () => {
  it("«Karta» havolasi, mas'ul, «Qabul qilish» (UNSORTED, mas'ulsiz)", async () => {
    const dealId = uuid();
    const accepted = vi.fn();
    server.use(
      http.post(`${API}/deals/${dealId}/accept`, () => {
        accepted();
        return HttpResponse.json({});
      }),
    );
    setupChat({
      detail: makeDetail({
        activeDeal: {
          id: dealId,
          number: 1,
          status: 'UNSORTED',
          stageId: null,
          needsReply: true,
          version: 0,
        },
      }),
    });
    const { user } = renderChat();
    expect(await screen.findByRole('heading', { name: 'Ali Valiyev' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ali Valiyev' })).toHaveAttribute(
      'href',
      `/clients/${CLIENT_ID}`,
    );
    expect(screen.getByText("Mas'ul yo'q")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Qabul qilish' }));
    await waitFor(() => expect(accepted).toHaveBeenCalled());
  });

  it("mas'ulni o'zgartirish faqat `clients.assign` bilan", async () => {
    setupChat({ detail: makeDetail({ owner: OTHER }) });
    const { user } = renderChat({ permissions: [] });
    expect(await screen.findByText("Mas'ul: Bobur")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yana' }));
    expect(
      await screen.findByRole('menuitem', { name: "O'qilmagan deb belgilash" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: "Mas'ulni o'zgartirish" }),
    ).not.toBeInTheDocument();
  });
});
