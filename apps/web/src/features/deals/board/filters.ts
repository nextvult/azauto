import type { BoardFilters } from '../types';

// F.8.5: doska filtri URL query'sida (havolani ulashsa bo'ladi). Qisqa nomlar:
//   ?q=…&owner=<uuid>&noTask=1&closed=1
export const URL_PARAMS = {
  q: 'q',
  owner: 'owner',
  noTask: 'noTask',
  closed: 'closed',
} as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * URL → filtr. Noto'g'ri qiymat (`owner` uuid emas) tashlanadi: backend 400 bermasin.
 * `ownerId` faqat `clients.readAll` bo'lsa olinadi (operatorga server baribir e'tibor bermaydi, 1.5).
 */
export function filtersFromSearch(sp: URLSearchParams, canFilterOwner: boolean): BoardFilters {
  const q = sp.get(URL_PARAMS.q)?.trim();
  const owner = sp.get(URL_PARAMS.owner);
  return {
    q: q && q.length >= 2 ? q.slice(0, 100) : undefined,
    ownerId: canFilterOwner && owner && UUID_RE.test(owner) ? owner : undefined,
    noTask: sp.get(URL_PARAMS.noTask) === '1' ? true : undefined,
    includeClosed: sp.get(URL_PARAMS.closed) === '1' ? true : undefined,
  };
}

/** Bitta parametrni almashtiradi (bo'sh qiymat — olib tashlanadi), qolganlari saqlanadi. */
export function withParam(
  sp: URLSearchParams,
  name: (typeof URL_PARAMS)[keyof typeof URL_PARAMS],
  value: string | null,
): URLSearchParams {
  const next = new URLSearchParams(sp);
  if (value === null || value === '') next.delete(name);
  else next.set(name, value);
  return next;
}
