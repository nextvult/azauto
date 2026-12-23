import { uuid } from '@/lib/uuid';
import { API, http, HttpResponse, server } from '@/test';
import type { Message } from '../../types';
import { makeMessage } from '../../testing/factories';
import { resetForTests as resetDrafts } from '../draftStore';
import { resetForTests as resetPending } from '../pending';
import type {
  ComposeTarget,
  ConversationDetail,
  DraftDto,
  MessagesPage,
  SendBody,
  UploadedFile,
} from '../types';

// Chat testlari uchun: detail/target fabrikalari va holatli soxta backend (MSW).

export const CLIENT_ID = '11111111-1111-4111-8111-111111111111';

export function makeTarget(over: Partial<ComposeTarget> = {}): ComposeTarget {
  return {
    key: 'TELEGRAM:acc-1:id-1',
    channel: 'TELEGRAM',
    accountId: '22222222-2222-4222-8222-222222222222',
    accountName: 'Asosiy bot',
    identityId: '33333333-3333-4333-8333-333333333333',
    address: '@ali',
    isNewChat: false,
    window: { state: 'NONE' },
    supports: {
      image: true,
      video: true,
      audio: true,
      voice: true,
      file: true,
      location: true,
      sticker: true,
      reply: true,
      caption: true,
    },
    maxFileBytes: 50 * 1024 * 1024,
    maxTextLength: 4096,
    captionMaxLength: 1024,
    voiceMimeTypes: [],
    ...over,
  };
}

export function makeDetail(over: Partial<ConversationDetail> = {}): ConversationDetail {
  const target = makeTarget();
  return {
    conversation: null,
    lastReadAt: null,
    client: {
      id: CLIENT_ID,
      number: 7,
      name: 'Ali Valiyev',
      avatarUrl: null,
      locale: 'uz',
      segment: 'RETAIL',
      isBlocked: false,
    },
    owner: null,
    activeDeal: null,
    compose: {
      targets: [target],
      defaultTargetKey: target.key,
      owner: null,
      reason: { required: false, givenToday: false },
      reasons: [],
      ai: { available: false },
      transcriber: { available: false },
    },
    draft: null,
    ...over,
  };
}

export const REASONS = [
  {
    code: 'OWNER_AWAY',
    nameUz: "Mas'ul yo'q",
    nameRu: 'Нет ответственного',
    requiresComment: false,
  },
  { code: 'OTHER', nameUz: 'Boshqa', nameRu: 'Другое', requiresComment: true },
];

/** Mijoz xabari (`clientId` va vaqt bilan). */
export function msg(over: Partial<Message> = {}): Message {
  return makeMessage({ clientId: CLIENT_ID, ...over });
}

export function isoAt(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

type SendReply = (
  body: SendBody,
  req: Request,
) => Response | undefined | Promise<Response | undefined>;

/**
 * Soxta backend. `history` — o'sish tartibida, eng yangisi oxirida; sahifalar `pageSize` dan
 * kesiladi (`before` = shu id'dan oldingilar). Yuborilganlar `history` ga qo'shiladi.
 */
export function setupChat(o: {
  detail?: ConversationDetail;
  history?: Message[];
  pageSize?: number;
  me?: { id: string; name: string };
  onSend?: SendReply;
}) {
  const state = {
    detail: o.detail ?? makeDetail(),
    history: [...(o.history ?? [])],
    sent: [] as Array<{ body: SendBody; idempotencyKey: string | null }>,
    reads: 0,
    drafts: [] as Array<{ body: DraftDto; keepalive: boolean }>,
    uploads: 0,
    messageRequests: [] as string[],
  };
  const pageSize = o.pageSize ?? 50;

  const page = (before: string | null): MessagesPage => {
    const end = before ? state.history.findIndex((m) => m.id === before) : state.history.length;
    const start = Math.max(0, end - pageSize);
    return {
      items: state.history.slice(start, end),
      prevCursor: start > 0 ? (state.history[start]?.id ?? null) : null,
      nextCursor: null,
    };
  };

  const toMessage = (body: SendBody): Message =>
    msg({
      id: uuid(),
      direction: body.mode === 'MESSAGE' ? 'OUT' : 'INTERNAL',
      type: body.mode === 'MESSAGE' ? 'TEXT' : body.mode,
      authorType: 'USER',
      author: o.me ?? null,
      text: body.text ?? null,
      status: body.mode === 'MESSAGE' ? 'SENT' : null,
      mentions: body.mentions ?? [],
      replyTo: body.replyToId
        ? { id: body.replyToId, type: 'TEXT', text: 'asl', authorType: 'CLIENT' }
        : null,
      occurredAt: new Date().toISOString(),
    });

  const base = `${API}/conversations/${CLIENT_ID}`;
  server.use(
    http.get(base, () => HttpResponse.json(state.detail)),
    http.get(`${base}/messages`, ({ request }) => {
      const url = new URL(request.url);
      state.messageRequests.push(url.search);
      const around = url.searchParams.get('around');
      if (around) {
        return HttpResponse.json({
          items: state.history.filter((m) => m.id === around),
          prevCursor: null,
          nextCursor: null,
        });
      }
      return HttpResponse.json(page(url.searchParams.get('before')));
    }),
    http.post(`${base}/messages`, async ({ request }) => {
      const body = (await request.json()) as SendBody;
      state.sent.push({ body, idempotencyKey: request.headers.get('Idempotency-Key') });
      const custom = await o.onSend?.(body, request);
      if (custom) return custom;
      const m = toMessage(body);
      state.history.push(m);
      return HttpResponse.json({ messages: [m] }, { status: 201 });
    }),
    http.post(`${base}/read`, () => {
      state.reads++;
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${base}/unread`, () => new HttpResponse(null, { status: 204 })),
    http.put(`${base}/draft`, async ({ request }) => {
      state.drafts.push({
        body: (await request.json()) as DraftDto,
        keepalive: request.keepalive,
      });
      return HttpResponse.json({});
    }),
    http.post(`${API}/files`, () => {
      state.uploads++;
      const f: UploadedFile = {
        id: uuid(),
        name: 'rasm.png',
        mime: 'image/png',
        size: 10,
        kind: 'IMAGE',
        url: '/files/rasm.png',
        previewUrl: '/files/rasm-preview.png',
      };
      return HttpResponse.json(f, { status: 201 });
    }),
  );
  return { state, toMessage };
}

export function resetChatState(): void {
  resetDrafts();
  resetPending();
}
