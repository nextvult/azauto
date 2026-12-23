import { ApiError, isApiError } from './errors';
import {
  buildUrl,
  currentRequestLocale,
  isRawBody,
  perform,
  toApiError,
  validate,
  type Method,
  type SchemaLike,
} from './publicClient';

/**
 * Mijozlar do'koni klienti (tz/10 8.3.2, 8.3.8): `/api/v1/shop`, xodim auth'idan alohida.
 * Access token faqat xotirada; refresh — httpOnly `srt` cookie (`POST /shop/auth/refresh`, rotatsiya).
 * 401 (`AUTH_TOKEN_EXPIRED` / `SHOP_AUTH_REQUIRED`) kelsa bitta umumiy refresh (single-flight) va
 * so'rov bir marta qayta yuboriladi; refresh muvaffaqiyatsiz bo'lsa mijoz mehmon holatiga o'tadi.
 * `fetch` bu yerda yozilmaydi — `publicClient.perform` orqali (F.2.2).
 */

export const SHOP_BASE = '/api/v1/shop';

export type ShopRequestOptions<T = unknown> = {
  query?: Record<string, unknown>;
  body?: unknown;
  signal?: AbortSignal;
  schema?: SchemaLike<T>;
  idempotencyKey?: string;
};

type TokenPayload = { accessToken: string };

let accessToken: string | null = null;
let refreshing: Promise<string> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of [...listeners]) l();
}

export function getShopToken(): string | null {
  return accessToken;
}

export function setShopToken(token: string | null): void {
  if (token === accessToken) return;
  accessToken = token;
  emit();
}

/** Kirish holati o'zgarishini kuzatish (`useSyncExternalStore`). */
export function subscribeShopToken(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const RETRYABLE = new Set(['AUTH_TOKEN_EXPIRED', 'AUTH_TOKEN_INVALID', 'SHOP_AUTH_REQUIRED']);
const NO_REFRESH = new Set(['/auth/refresh', '/auth/logout', '/auth/login']);

async function send<T>(
  method: Method,
  path: string,
  o: ShopRequestOptions<T>,
  token: string | null,
): Promise<T> {
  const headers = new Headers();
  headers.set('Accept', 'application/json');
  headers.set('Accept-Language', currentRequestLocale());
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (o.idempotencyKey) headers.set('Idempotency-Key', o.idempotencyKey);
  let body: BodyInit | undefined;
  if (o.body !== undefined) {
    if (isRawBody(o.body)) body = o.body;
    else {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(o.body);
    }
  }
  const url = buildUrl(SHOP_BASE, path, o.query);
  const res = await perform({
    method,
    url,
    headers,
    body,
    signal: o.signal,
    keepalive: false,
    responseType: 'json',
  });
  if (res.ok) return validate(res.data, o.schema, url);
  throw toApiError(res);
}

/**
 * Single-flight refresh: bir vaqtda kelgan 401'lar bitta `POST /auth/refresh` kutadi.
 * Xato bo'lsa token o'chiriladi (mehmon) va xato qaytadi.
 */
export function refreshShopToken(): Promise<string> {
  refreshing ??= send<TokenPayload>('POST', '/auth/refresh', {}, null)
    .then((r) => {
      setShopToken(r.accessToken);
      return r.accessToken;
    })
    .catch((e: unknown) => {
      // Tarmoq xatosida sessiya saqlanadi (cookie hali yaroqli bo'lishi mumkin).
      if (isApiError(e) && e.status !== 0) setShopToken(null);
      throw e;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function request<T>(method: Method, path: string, o: ShopRequestOptions<T> = {}) {
  const token = accessToken;
  try {
    return await send(method, path, o, token);
  } catch (e) {
    if (
      !token ||
      NO_REFRESH.has(path) ||
      !(e instanceof ApiError) ||
      e.status !== 401 ||
      !RETRYABLE.has(e.code)
    )
      throw e;
    // Boshqa so'rov tokenni allaqachon almashtirgan bo'lsa — yangisi bilan.
    const next = accessToken && accessToken !== token ? accessToken : await refreshShopToken();
    return send(method, path, o, next);
  }
}

export const shopApi = {
  get: <T>(path: string, o?: ShopRequestOptions<T>) => request<T>('GET', path, o),
  post: <T>(path: string, o?: ShopRequestOptions<T>) => request<T>('POST', path, o),
  put: <T>(path: string, o?: ShopRequestOptions<T>) => request<T>('PUT', path, o),
  patch: <T>(path: string, o?: ShopRequestOptions<T>) => request<T>('PATCH', path, o),
};

/** Testlar uchun (`resetAppState` modulni topib chaqiradi). */
export function resetForTests(): void {
  accessToken = null;
  refreshing = null;
  listeners.clear();
}
