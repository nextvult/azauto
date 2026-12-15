import { http, HttpResponse } from 'msw';
import type { DealCard } from '../types';
import { pageOf } from './factories';

// `@/test` ni faqat `*.test.*` fayllar import qila oladi (lint), shuning uchun yo'l shu yerda.
const API = '/api/v1';

/**
 * `GET /deals/unsorted`: berilgan qatorlar `limit` bo'yicha kursor bilan beriladi.
 * Qaytgan `seen` — kelgan so'rovlar (URL) ro'yxati.
 */
export function unsortedListHandler(getCards: () => DealCard[]) {
  const seen: URL[] = [];
  const handler = http.get(`${API}/deals/unsorted`, ({ request }) => {
    const url = new URL(request.url);
    seen.push(url);
    const limit = Number(url.searchParams.get('limit') ?? 50);
    return HttpResponse.json(pageOf(getCards(), url.searchParams.get('cursor'), limit));
  });
  return { handler, seen };
}
