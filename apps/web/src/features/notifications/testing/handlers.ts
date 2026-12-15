// MSW handlerlari (holatli soxta server): `GET /notifications` (kursor), `GET /badges`,
// `POST /notifications/:id/read`, `POST /notifications/read-all`.
import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Badges, NotificationItem } from '../types';
import { makeBadges } from './factories';

const API = '/api/v1';

export type NotificationsServer = {
  handlers: HttpHandler[];
  state: { items: NotificationItem[]; badges: Badges };
  calls: { list: URL[]; badges: number; read: string[]; readAll: number };
};

/** Kursor — keyingi sahifa boshlanadigan indeks (soddalik uchun). */
export function createNotificationsServer(
  initial: { items?: NotificationItem[]; badges?: Partial<Badges> } = {},
  opts: { readError?: () => Response | null; readAllError?: () => Response | null } = {},
): NotificationsServer {
  const state = { items: [...(initial.items ?? [])], badges: makeBadges(initial.badges) };
  const calls = { list: [] as URL[], badges: 0, read: [] as string[], readAll: 0 };
  const handlers = [
    http.get(`${API}/notifications`, ({ request }) => {
      const url = new URL(request.url);
      calls.list.push(url);
      const limit = Number(url.searchParams.get('limit') ?? 50);
      const start = Number(url.searchParams.get('cursor') ?? 0);
      const items = state.items.slice(start, start + limit);
      const next = start + limit < state.items.length ? String(start + limit) : null;
      return HttpResponse.json({ items, nextCursor: next });
    }),
    http.get(`${API}/badges`, () => {
      calls.badges += 1;
      return HttpResponse.json(state.badges);
    }),
    http.post(`${API}/notifications/read-all`, () => {
      calls.readAll += 1;
      const err = opts.readAllError?.();
      if (err) return err;
      state.items = state.items.map((i) => ({ ...i, isRead: true }));
      state.badges = { ...state.badges, notificationsUnread: 0 };
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${API}/notifications/:id/read`, ({ params }) => {
      const id = String(params.id);
      calls.read.push(id);
      const err = opts.readError?.();
      if (err) return err;
      const wasUnread = state.items.some((i) => i.id === id && !i.isRead);
      state.items = state.items.map((i) => (i.id === id ? { ...i, isRead: true } : i));
      if (wasUnread) {
        state.badges = {
          ...state.badges,
          notificationsUnread: Math.max(0, (state.badges.notificationsUnread ?? 0) - 1),
        };
      }
      return new HttpResponse(null, { status: 204 });
    }),
  ];
  return { handlers, state, calls };
}
