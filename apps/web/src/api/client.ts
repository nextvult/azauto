import type { Segment } from '@azauto/shared';
import type { ZodType } from 'zod';
import { getAccessToken } from '@/auth/authStore';
import { ensureFreshToken, refreshAccessToken } from '@/auth/refresh';
import { forceLogout } from '@/auth/session';
import { i18n } from '@/i18n';
import { ApiError, isApiError } from './errors';
import { networkActivity, type RequestOutcome } from './networkActivity';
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

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type Kind = 'api' | 'public';
type ResponseType = 'json' | 'blob';

const API_BASE = '/api/v1';
const PUBLIC_BASE = '/api/public';
const DEFAULT_TIMEOUT_MS = 15_000; // F.16.5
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

function timeoutMs(): number {
  const raw: unknown = import.meta.env.VITE_REQUEST_TIMEOUT_MS;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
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

// --- URL va sarlavhalar ---

function appendQuery(params: URLSearchParams, key: string, value: unknown): void {
  if (value === undefined) return; // F.5.2: undefined maydonlar tashlanadi
  if (Array.isArray(value)) {
    for (const v of value) appendQuery(params, key, v);
    return;
  }
  if (value instanceof Date) params.append(key, value.toISOString());
  else if (value === null) params.append(key, '');
  else if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    params.append(key, String(value));
  } else params.append(key, JSON.stringify(value) ?? '');
}

function buildUrl(base: string, path: string, query: Record<string, unknown> | undefined): string {
  const params = new URLSearchParams();
  if (query) for (const [k, v] of Object.entries(query)) appendQuery(params, k, v);
  const qs = params.toString();
  return `${base}${path}${qs ? `${path.includes('?') ? '&' : '?'}${qs}` : ''}`;
}

function isRawBody(body: unknown): body is BodyInit {
  return (
    (typeof FormData !== 'undefined' && body instanceof FormData) ||
    (typeof Blob !== 'undefined' && body instanceof Blob) ||
    (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams)
  );
}

// --- Javobni o'qish ---

type RawResponse = { status: number; ok: boolean; headers: Headers; data: unknown };

async function readBody(res: Response, type: ResponseType): Promise<unknown> {
  if (res.ok && type === 'blob') return res.blob();
  if (res.status === 204 || res.status === 205) return undefined;
  const text = await res.text();
  if (!text) return undefined;
  const contentType = res.headers.get('Content-Type') ?? '';
  if (contentType.includes('json')) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, Math.ceil(secs));
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A.5.3 `{ error: { code, message, details } }` → `ApiError`. */
function toApiError(r: RawResponse): ApiError {
  const err = isRecord(r.data) && isRecord(r.data.error) ? r.data.error : null;
  const details = err?.details;
  const code =
    typeof err?.code === 'string' ? err.code : r.status >= 500 ? 'INTERNAL' : `HTTP_${r.status}`;
  const detailRequestId =
    isRecord(details) && typeof details.requestId === 'string' ? details.requestId : undefined;
  const detailRetryAfter =
    isRecord(details) && typeof details.retryAfter === 'number' ? details.retryAfter : undefined;
  return new ApiError({
    status: r.status,
    code,
    message: typeof err?.message === 'string' ? err.message : code,
    details,
    requestId: r.headers.get('X-Request-Id') ?? detailRequestId,
    retryAfter: parseRetryAfter(r.headers.get('Retry-After')) ?? detailRetryAfter,
  });
}

function outcomeOf(status: number): RequestOutcome {
  if (status >= 500) return 'server';
  if (status >= 400) return 'http';
  return 'ok';
}

// --- Bitta tarmoq urinishi ---

type Attempt = {
  method: Method;
  url: string;
  headers: Headers;
  body: BodyInit | undefined;
  signal: AbortSignal | undefined;
  keepalive: boolean;
  responseType: ResponseType;
};

/**
 * Bitta `fetch`: vaqt tugashi (F.16.5), tashqi `AbortSignal`, sekin aloqa o'lchovi (F.10.2).
 * Vaqt tanani o'qishni ham qamraydi: sarlavha kelib, tana osilib qolsa ham `TIMEOUT`.
 */
async function perform(a: Attempt): Promise<RawResponse> {
  const write = a.method !== 'GET';
  if (a.signal?.aborted) throw a.signal.reason ?? new DOMException('Aborted', 'AbortError');

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs());
  const onAbort = () => controller.abort(a.signal?.reason);
  a.signal?.addEventListener('abort', onAbort, { once: true });
  const activity = networkActivity.begin();
  let outcome: RequestOutcome = 'network';

  try {
    const res = await fetch(a.url, {
      method: a.method,
      headers: a.headers,
      body: a.body ?? null,
      credentials: 'same-origin',
      keepalive: a.keepalive,
      signal: controller.signal,
    });
    const data = await readBody(res, a.responseType);
    outcome = outcomeOf(res.status);
    return { status: res.status, ok: res.ok, headers: res.headers, data };
  } catch (e) {
    if (timedOut) {
      outcome = 'timeout';
      throw new ApiError({ status: 0, code: 'TIMEOUT' });
    }
    if (a.signal?.aborted) {
      // Foydalanuvchi/TanStack Query bekor qildi — bu TIMEOUT ham, NETWORK ham emas.
      outcome = 'aborted';
      throw a.signal.reason ?? e;
    }
    outcome = 'network';
    throw new ApiError({
      status: 0,
      code: 'NETWORK',
      message: e instanceof Error ? e.message : 'NETWORK',
    });
  } finally {
    clearTimeout(timer);
    a.signal?.removeEventListener('abort', onAbort);
    networkActivity.end(activity, outcome, write);
  }
}

// --- Asosiy oqim ---

function validate<T>(data: unknown, schema: ZodType<T> | undefined, url: string): T {
  if (!schema) return data as T;
  if (!import.meta.env.PROD) return schema.parse(data); // F.4.6: ajralish darhol ko'rinsin
  const result = schema.safeParse(data);
  if (!result.success) {
    // Production: ilova ishlashda davom etadi, faqat log.
    console.error('[api] javob sxemaga mos emas', url, result.error.issues);
    return data as T;
  }
  return result.data;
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
  kind: Kind,
  method: Method,
  path: string,
  o: RequestOptions<T>,
  responseType: ResponseType,
  retried = false,
): Promise<T> {
  const isApi = kind === 'api';
  const bare = path.split('?')[0] ?? path;
  const cycle = isApi && !NO_REFRESH_PATHS.has(bare);

  // F.13.4: majburiy yangilanishda yozuvchi so'rovlar yuborilmaydi (saqlanmasligi aniq).
  if (
    isApi &&
    method !== 'GET' &&
    versionStore.get() === 'required' &&
    !ALLOWED_WHEN_OUTDATED.has(bare)
  ) {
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

  const sentToken = isApi ? getAccessToken() : null;
  if (isApi) {
    if (sentToken) headers.set('Authorization', `Bearer ${sentToken}`);
    const segment = o.segment ?? segmentProvider();
    if (segment) headers.set('X-Segment', segment);
    const version = clientVersion();
    if (version) headers.set('X-Client-Version', version);
    const action = userActionHeader(method, o);
    if (action) headers.set('X-User-Action', action);
  }

  const url = buildUrl(isApi ? API_BASE : PUBLIC_BASE, path, o.query);
  const res = await perform({
    method,
    url,
    headers,
    body,
    signal: o.signal,
    keepalive: o.keepalive ?? false,
    responseType,
  });

  if (isApi) observeVersionHeaders(res.headers);
  if (res.ok) return validate(res.data, o.schema, url);

  const error = toApiError(res);
  if (isApi && error.status === 426 && error.code === 'CLIENT_OUTDATED') markClientOutdated();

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
      return request(kind, method, path, o, responseType, true);
    }
  }
  throw error;
}

export const api = {
  get<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('api', 'GET', path, o, 'json');
  },
  post<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('api', 'POST', path, o, 'json');
  },
  patch<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('api', 'PATCH', path, o, 'json');
  },
  put<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('api', 'PUT', path, o, 'json');
  },
  delete<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('api', 'DELETE', path, o, 'json');
  },
  /** F.4.1: Authorization kerak bo'lgani uchun `<a href>` emas — `Blob`. */
  download(path: string, query?: Record<string, unknown>): Promise<Blob> {
    return request<Blob>('api', 'GET', path, query ? { query } : {}, 'blob');
  },
  /** F.8.4: `/api/public/...` — tokensiz, refresh'siz. */
  publicGet<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('public', 'GET', path, o, 'json');
  },
  publicPost<T>(path: string, o: RequestOptions<T> = {}): Promise<T> {
    return request<T>('public', 'POST', path, o, 'json');
  },
};

/** Test muhiti (resetAppState chaqiradi): faollik belgisi testlar orasida o'tmasin. */
export function resetForTests(): void {
  lastUserActionAt = Number.NEGATIVE_INFINITY;
}
