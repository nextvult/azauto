import { API, http, HttpResponse } from '@/test';
import type { Conversation, ConversationCounts, QuickReply } from '../types';
import { cursorOf } from './factories';

// MSW handlerlar (F.15.0.2). Yo'llar: apps/api/src/modules/conversations/conversations.routes.ts.

/**
 * `GET /conversations`: `pages` — tayyor sahifalar (kursor `cursor-1`, `cursor-2`…). Har so'rov `seen` ga yoziladi.
 * Sahifa tanlash `cursor` bo'yicha (kursorsiz — birinchi).
 */
export function conversationsListHandler(pages: Conversation[][] | (() => Conversation[][])) {
  const seen: URL[] = [];
  const handler = http.get(`${API}/conversations`, ({ request }) => {
    const url = new URL(request.url);
    seen.push(url);
    const all = typeof pages === 'function' ? pages() : pages;
    const cursor = url.searchParams.get('cursor');
    const index = cursor ? Number(cursor.replace('cursor-', '')) : 0;
    const items = all[index] ?? [];
    return HttpResponse.json({
      items,
      nextCursor: index + 1 < all.length ? cursorOf(index + 1) : null,
    });
  });
  return { handler, seen };
}

export function conversationCountsHandler(
  counts: ConversationCounts | (() => ConversationCounts) = {
    needsReply: 0,
    unsorted: 0,
    unread: 0,
  },
) {
  const seen: URL[] = [];
  const handler = http.get(`${API}/conversations/counts`, ({ request }) => {
    seen.push(new URL(request.url));
    return HttpResponse.json(typeof counts === 'function' ? counts() : counts);
  });
  return { handler, seen };
}

/** `GET /templates` (+ ixtiyoriy CRUD holati bilan): o'zgaruvchan `state.items`. */
export function quickRepliesHandlers(initial: QuickReply[]) {
  const state = { items: [...initial] };
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  const handlers = [
    http.get(`${API}/templates`, () => HttpResponse.json({ items: state.items })),
    http.post(`${API}/templates`, async ({ request }) => {
      const body = (await request.json()) as Partial<QuickReply>;
      calls.push({ method: 'POST', path: '/templates', body });
      const created = {
        id: crypto.randomUUID(),
        segment: null,
        textUz: '',
        textRu: '',
        channels: [],
        position: state.items.length,
        updatedAt: new Date().toISOString(),
        version: 0,
        ...body,
      } as QuickReply;
      state.items = [...state.items, created];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.patch(`${API}/templates/:id`, async ({ request, params }) => {
      const body = (await request.json()) as Partial<QuickReply>;
      calls.push({ method: 'PATCH', path: `/templates/${String(params.id)}`, body });
      const cur = state.items.find((r) => r.id === params.id);
      if (!cur)
        return HttpResponse.json({ error: { code: 'TEMPLATE_NOT_FOUND' } }, { status: 404 });
      const next = { ...cur, ...body, version: cur.version + 1 };
      state.items = state.items.map((r) => (r.id === cur.id ? next : r));
      return HttpResponse.json(next);
    }),
    http.delete(`${API}/templates/:id`, ({ params }) => {
      calls.push({ method: 'DELETE', path: `/templates/${String(params.id)}` });
      state.items = state.items.filter((r) => r.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.put(`${API}/templates/order`, async ({ request }) => {
      const body = (await request.json()) as { ids: string[] };
      calls.push({ method: 'PUT', path: '/templates/order', body });
      state.items = body.ids.map((id, i) => ({
        ...state.items.find((r) => r.id === id)!,
        position: i,
      }));
      return new HttpResponse(null, { status: 204 });
    }),
  ];
  return { handlers, state, calls };
}

/**
 * jsdom'da elementlar o'lchamsiz: virtual ro'yxat 0 px ko'radi va hech narsa chizmaydi.
 * Bu yordamchi `client*` (oyna) va `offset*` (qator) o'lchamlarini belgilaydi, shunda
 * `@tanstack/react-virtual` ko'rinadigan qatorlarni hisoblaydi. `restore()` bilan qaytariladi.
 */
export function mockVirtualViewport(size = { width: 400, height: 800 }): () => void {
  const props = {
    clientHeight: size.height,
    clientWidth: size.width,
    offsetHeight: size.height,
    offsetWidth: size.width,
  } as const;
  const saved = Object.entries(props).map(
    ([name]) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const,
  );
  for (const [name, value] of Object.entries(props)) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: () => value });
  }
  return () => {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor);
      else Reflect.deleteProperty(HTMLElement.prototype, name);
    }
  };
}
