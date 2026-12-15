import type { Segment } from '@azauto/shared';
import type { ZodType } from 'zod';
import { getAccessToken } from '@/auth/authStore';
import { ensureFreshToken, refreshAccessToken } from '@/auth/refresh';
import { forceLogout } from '@/auth/session';
import { i18n } from '@/i18n';
import { ApiError, isApiError } from './errors';
import {
  buildUrl,
  isRawBody,
  perform,
  publicGet,
  publicPost,
  setPublicLocaleSource,
  toApiError,
  validate,
  type Method,
  type ResponseType,
} from './publicClient';
import { clientVersion, markClientOutdated, observeVersionHeaders, versionStore } from './version';

/**
 * Yagona `fetch` joyi (F.4.1, F.2.2). Komponent, hook va feature'lar faqat shu `api` orqali so'raydi.
 */

export type RequestOptions<T = unknown> = {
  query?: Record<string, unknown>;
  body?: unknown;
  signal?: AbortSignal;
  /** Sarlavhani bekor qiladi (F.9.5.6: sahifa ichidagi Dona | Optom). */
  segment?: Segment;
  /** dev/test: `parse`; prod: `safeParse` + log (F.4.6). */
  schema?: ZodType<T>;
  keepalive?: boolean;
  idempotencyKey?: string;
  /** Faqat foydalanuvchi bosmagan avtomatik POST uchun `false` (F.4.1 `X-User-Action`). */
  userAction?: boolean;
};

const API_BASE = '/api/v1';
/** F.4.3.8: bu yo'llarning 401 i refresh sikliga kirmaydi (logout javobi doim 204). */
const NO_REFRESH_PATHS = new Set(['/auth/login', '/auth/refresh', '/auth/logout']);
const REFRESHABLE = new Set(['AUTH_TOKEN_EXPIRED', 'AUTH_TOKEN_INVALID']);
const SESSION_ENDED = new Set(['AUTH_SESSION_REPLACED', 'AUTH_SESSION_REVOKED']);
/**
 * F.13.4 istisnosi: majburiy yangilanishda ham yuboriladigan yozuvchi so'rovlar. Ular ma'lumot
 * yozmaydi: chiqish (xodim eski versiyada ham chiqa olsin) va token yangilash (o'qish ishlab tursin).
 */
const ALLOWED_WHEN_OUTDATED = new Set(['/auth/logout', '/auth/refresh']);

// --- Ro'yxatdan o'tkazish (inversiya: yuqori qatlam beradi) ---

let segmentProvider: () => Segment | undefined = () => undefined;
let localeProvider: (() => string) | null = null;

/** Shell beradi. `undefined` → `X-Segment` yuborilmaydi (F.9.3: faqat `segment.switch` ruxsatida). */
export function setSegmentProvider(fn: () => Segment | undefined): void {
  segmentProvider = fn;
}

export function setLocaleProvider(fn: () => string): void {
  localeProvider = fn;
}

function currentLocale(): string {
  return localeProvider?.() ?? i18n.resolvedLanguage ?? i18n.language ?? 'uz';
}

// --- X-User-Action (F.4.1, 5.7.2) ---

const USER_ACTION_WINDOW_MS = 60_000;
let lastUserActionAt = Number.NEGATIVE_INFINITY;

function markUserAction(): void {
  lastUserActionAt = Date.now();
}

// Tinglovchilar modul yuklanganda bir marta ulanadi.
if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'keydown', 'touchstart'] as const) {
    window.addEventListener(type, markUserAction, { capture: true, passive: true });
  }
}

function userActionHeader(method: Method, o: { userAction?: boolean }): string | undefined {
  if (method === 'GET') {
    const active = o.userAction ?? Date.now() - lastUserActionAt <= USER_ACTION_WINDOW_MS;
    return active ? '1' : undefined; // fondagi qayta so'rov — sarlavhasiz
  }
  return o.userAction === false ? '0' : undefined;
}

/** F.4.3.6–7: refresh xatosi kutayotgan so'rovga qanday qaytadi. */
function refreshFailure(e: unknown): unknown {
  if (!isApiError(e)) return e;
  if (e.status === 401) {
    forceLogout(e.code);
    return e;
  }
  if (e.code === 'NETWORK' || e.code === 'TIMEOUT' || e.status >= 500) {
    // Chiqarib yuborilmaydi: so'rov NETWORK bilan tugaydi, banner chiqadi (F.10).
    return new ApiError({ status: 0, code: 'NETWORK', requestId: e.requestId });
  }
  return e;
}

async function request<T>(
  method: Method,
  path: string,
  o: RequestOptions<T>,
  responseType: ResponseType,
  retried = false,
): Promise<T> {
  const bare = path.split('?')[0] ?? path;
  const cycle = !NO_REFRESH_PATHS.has(bare);

  // F.13.4: majburiy yangilanishda yozuvchi so'rovlar yuborilmaydi (saqlanmasligi aniq).
  if (method !== 'GET' && versionStore.get() === 'required' && !ALLOWED_WHEN_OUTDATED.has(bare)) {
    throw new ApiError({ status: 426, code: 'CLIENT_OUTDATED' });
  }

  // F.4.3.9: `exp`ga ≤ 60 s qolsa oldindan yangilash.
  if (cycle && !retried) {
    try {
      await ensureFreshToken();
    } catch (e) {
      if (isApiError(e) && e.status === 401) throw refreshFailure(e);
      // Tarmoq xatosi: token hali amal qiladi — so'rov joriy token bilan ketaveradi.
    }
  }

  const headers = new Headers();
  headers.set('Accept', responseType === 'blob' ? '*/*' : 'application/json');
  headers.set('Accept-Language', currentLocale());
  let body: BodyInit | undefined;
  if (o.body !== undefined) {
    if (isRawBody(o.body)) body = o.body;
    else {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(o.body);
    }
  }
  if (o.idempotencyKey) headers.set('Idempotency-Key', o.idempotencyKey);

  const sentToken = getAccessToken();
  if (sentToken) headers.set('Authorization', `Bearer ${sentToken}`);
  const segment = o.segment ?? segmentProvider();
  if (segment) headers.set('X-Segment', segment);
  const version = clientVersion();
  if (version) headers.set('X-Client-Version', version);
  const action = userActionHeader(method, o);
  if (action) headers.set('X-User-Action', action);

  const url = buildUrl(API_BASE, path, o.query);
  const res = await perform({
    method,
    url,
    headers,
    body,
    signal: o.signal,
    keepalive: o.keepalive ?? false,
    responseType,
  });

  observeVersionHeaders(res.headers);
  if (res.ok) return validate(res.data, o.schema, url);

  const error = toApiError(res);
  if (error.status === 426 && error.code === 'CLIENT_OUTDATED') markClientOutdated();

  if (cycle && error.status === 401) {
    // F.4.3.3: sessiya yopilgan — refresh urinilmaydi.
    if (SESSION_ENDED.has(error.code)) {
      forceLogout(error.code);
      throw error;
    }
    if (REFRESHABLE.has(error.code)) {
      // F.4.3.5: qayta yuborilgan so'rov yana 401 — cheksiz sikl yo'q.
      if (retried) {
        forceLogout('AUTH_SESSION_REVOKED');
        throw error;
      }
      // Boshqa so'rov token'ni allaqachon yangilagan bo'lsa, qayta refresh kerak emas.
      const current = getAccessToken();
      if (!current || current === sentToken) {
        try {
          await refreshAccessToken(); // F.4.3.4: single-flight
        } catch (e) {
          throw refreshFailure(e);
        }
      }
      return request(method, path, o, responseType, true);
    }
  }
  throw error;
}

export const api = {
  get<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('GET', path, o, 'json');
  },
  post<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('POST', path, o, 'json');
  },
  patch<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('PATCH', path, o, 'json');
  },
  put<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('PUT', path, o, 'json');
  },
  delete<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('DELETE', path, o, 'json');
  },
  /** F.4.1: Authorization kerak bo'lgani uchun `<a href>` emas — `Blob`. */
  download(path: string, query?: Record<string, unknown>): Promise<Blob> {
    return request<Blob>('GET', path, query ? { query } : {}, 'blob');
  },
  /** F.8.4: `/api/public/...` — tokensiz, refresh'siz. */
  publicGet<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return publicGet<T>(path, o);
  },
  publicPost<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return publicPost<T>(path, o);
  },
};

// Ochiq so'rovlar (`Accept-Language`) ham Shell tilini ko'rsin.
setPublicLocaleSource(currentLocale);

/** Test muhiti (resetAppState chaqiradi): faollik belgisi testlar orasida o'tmasin. */
export function resetForTests(): void {
  lastUserActionAt = Number.NEGATIVE_INFINITY;
}
