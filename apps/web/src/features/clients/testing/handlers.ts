// Mijozlar moduli MSW handlerlari (F.15.0.2). Har chaqiruv so'rov URL'ini `log` ga yozadi,
// testlar qaysi parametrlar ketganini tekshiradi.
import { HttpResponse, http } from 'msw';
import type { ClientCounts, ClientListItem, TrashedClient } from '../types';
import { makeClientCounts } from './factories';

/** `@/test` dagi `API` bilan bir xil (bu fayl test bo'lmagani uchun `@/test` ni import qilmaydi). */
const API = '/api/v1';

export type RequestLog = URL[];

/** Kursorli sahifa: `cursor` — elementlar indeksi (testda shaffof bo'lishi shart emas). */
function paginate<T>(items: readonly T[], url: URL, defaultLimit: number) {
  const limit = Number(url.searchParams.get('limit') ?? defaultLimit);
  const start = Number(url.searchParams.get('cursor') ?? 0);
  const page = items.slice(start, start + limit);
  const end = start + page.length;
  return { items: page, nextCursor: end < items.length ? String(end) : null };
}

export function clientsListHandler(
  items: readonly ClientListItem[] | ((url: URL) => readonly ClientListItem[]),
  log?: RequestLog,
) {
  return http.get(`${API}/clients`, ({ request }) => {
    const url = new URL(request.url);
    log?.push(url);
    const all = typeof items === 'function' ? items(url) : items;
    return HttpResponse.json(paginate(all, url, 20));
  });
}

export function clientCountsHandler(
  counts: Partial<ClientCounts> | ((url: URL) => Partial<ClientCounts>) = {},
  log?: RequestLog,
) {
  return http.get(`${API}/clients/counts`, ({ request }) => {
    const url = new URL(request.url);
    log?.push(url);
    return HttpResponse.json(makeClientCounts(typeof counts === 'function' ? counts(url) : counts));
  });
}

export function trashListHandler(items: readonly TrashedClient[], log?: RequestLog) {
  return http.get(`${API}/clients/trash`, ({ request }) => {
    const url = new URL(request.url);
    log?.push(url);
    return HttpResponse.json(paginate(items, url, 50));
  });
}

export type StaffRow = { id: string; name: string; role: string; isActive: boolean };

export function usersHandler(rows: readonly StaffRow[]) {
  return http.get(`${API}/users`, () => HttpResponse.json({ items: rows, nextCursor: null }));
}
