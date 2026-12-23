// To'lovlar (cheklar) MSW handlerlari (F.15.0.2). Har chaqiruv so'rov URL'ini `log` ga yozadi,
// testlar qaysi parametrlar ketganini tekshiradi.
import { HttpResponse, http } from 'msw';
import type { ClientOrderOption, Receipt } from '../types';

/** `@/test` dagi `API` bilan bir xil (bu fayl test bo'lmagani uchun `@/test` ni import qilmaydi). */
const API = '/api/v1';

export type RequestLog = URL[];

/** Kursorli sahifa: `cursor` — element indeksi (testda shaffof bo'lishi shart emas). */
function paginate<T>(items: readonly T[], url: URL) {
  const limit = Number(url.searchParams.get('limit') ?? 50);
  const start = Number(url.searchParams.get('cursor') ?? 0);
  const page = items.slice(start, start + limit);
  const end = start + page.length;
  return { items: page, nextCursor: end < items.length ? String(end) : null };
}

export function receiptsListHandler(
  items: readonly Receipt[] | ((url: URL) => readonly Receipt[]),
  log?: RequestLog,
) {
  return http.get(`${API}/receipts`, ({ request }) => {
    const url = new URL(request.url);
    log?.push(url);
    return HttpResponse.json(paginate(typeof items === 'function' ? items(url) : items, url));
  });
}

/** `GET /orders?clientId=` — buyurtma qatori backend 4.8.7 shaklidan faqat kerakli maydonlar. */
export function clientOrdersHandler(orders: readonly ClientOrderOption[], log?: RequestLog) {
  return http.get(`${API}/orders`, ({ request }) => {
    const url = new URL(request.url);
    log?.push(url);
    return HttpResponse.json({ items: orders, nextCursor: null });
  });
}

type Action = 'confirm' | 'unconfirm';

/** `POST /receipts/:id/confirm|unconfirm` → yangilangan chek (backend `getReceipt`). */
export function receiptActionHandler(
  action: Action,
  respond: (id: string) => Receipt | Response,
  log?: RequestLog,
) {
  return http.post(`${API}/receipts/:id/${action}`, ({ request, params }) => {
    log?.push(new URL(request.url));
    const r = respond(String(params.id));
    return r instanceof Response ? r : HttpResponse.json(r);
  });
}

/** `PATCH /receipts/:id` `{ orderId, version }`. */
export function receiptPatchHandler(
  respond: (id: string, body: { orderId: string | null; version: number }) => Receipt | Response,
  bodies?: unknown[],
) {
  return http.patch(`${API}/receipts/:id`, async ({ request, params }) => {
    const body = (await request.json()) as { orderId: string | null; version: number };
    bodies?.push(body);
    const r = respond(String(params.id), body);
    return r instanceof Response ? r : HttpResponse.json(r);
  });
}
