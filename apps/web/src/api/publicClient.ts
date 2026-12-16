import { ApiError } from './errors';
import { networkActivity, type RequestOutcome } from './networkActivity';

/**
 * Tarmoq quyi qatlami va ochiq (`/api/public/...`) so'rovlar (F.4.1, F.8.4).
 *
 * Alohida fayl, chunki ochiq forma (`/f/:slug`) yengil bundle bo'lishi kerak (F.14.1): bu fayl auth,
 * refresh, socket va `zod`ni TORTMAYDI. `client.ts` (tokenli `/api/v1`) bu yerdagi `perform`,
 * `buildUrl` va `toApiError`dan foydalanadi, ya'ni `fetch` yozilgan joy ikkita: shu fayl va `client.ts`
 * (lint istisnosi `eslint.config.js`da).
 */

export type PublicRequestOptions<T = unknown> = {
  query?: Record<string, unknown>;
  body?: unknown;
  signal?: AbortSignal;
  /** dev/test: `parse`; prod: `safeParse` + log (F.4.6). Faqat tur: bu yerda `zod` import qilinmaydi. */
  schema?: SchemaLike<T>;
  keepalive?: boolean;
  idempotencyKey?: string;
};

/** `zod` sxemasining shu yerga kerakli qismi (tur sifatida; ish vaqtida `zod` kerak emas). */
export type SchemaLike<T> = {
  parse(data: unknown): T;
  safeParse(
    data: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: unknown } };
};

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type ResponseType = 'json' | 'blob';

export const PUBLIC_BASE = '/api/public';
const DEFAULT_TIMEOUT_MS = 15_000; // F.16.5

let localeSource: () => string = () => document.documentElement.lang || 'uz';

/** `Accept-Language` manbasi. `client.ts` o'zining (Shell tilini biladigan) manbasini ulaydi. */
export function setPublicLocaleSource(fn: () => string): void {
  localeSource = fn;
}

export function currentRequestLocale(): string {
  return localeSource();
}

function timeoutMs(): number {
  const raw: unknown = import.meta.env.VITE_REQUEST_TIMEOUT_MS;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

// --- URL ---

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

/**
 * Yo'lda nuqta-segment (`..`, `.`, `%2e%2e`) yoki `\` bo'lsa — rad (client-side path traversal).
 * Yo'lga URL'dan olingan id qo'yiladi (`/clients/${id}`): `useParams` `%2F` ni `/` ga ochadi, shunda
 * `/clients/..%2Fusers%2F…` havolasi so'rovni boshqa endpoint'ga burib yuborardi. Server 404 kabi.
 */
function assertSafePath(path: string): void {
  const bare = path.split(/[?#]/, 1)[0] ?? '';
  const bad =
    bare.includes('\\') ||
    bare.split('/').some((seg) => {
      const s = seg.replace(/%2e/gi, '.');
      return s === '.' || s === '..';
    });
  if (bad) throw new ApiError({ status: 404, code: 'NOT_FOUND' });
}

export function buildUrl(
  base: string,
  path: string,
  query: Record<string, unknown> | undefined,
): string {
  assertSafePath(path);
  const params = new URLSearchParams();
  if (query) for (const [k, v] of Object.entries(query)) appendQuery(params, k, v);
  const qs = params.toString();
  return `${base}${path}${qs ? `${path.includes('?') ? '&' : '?'}${qs}` : ''}`;
}

export function isRawBody(body: unknown): body is BodyInit {
  return (
    (typeof FormData !== 'undefined' && body instanceof FormData) ||
    (typeof Blob !== 'undefined' && body instanceof Blob) ||
    (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams)
  );
}

// --- Javobni o'qish ---

export type RawResponse = { status: number; ok: boolean; headers: Headers; data: unknown };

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
export function toApiError(r: RawResponse): ApiError {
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

export type Attempt = {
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
export async function perform(a: Attempt): Promise<RawResponse> {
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

// --- Javobni tekshirish ---

export function validate<T>(data: unknown, schema: SchemaLike<T> | undefined, url: string): T {
  if (!schema) return data as T;
  if (!import.meta.env.PROD) return schema.parse(data); // F.4.6: ajralish darhol ko'rinsin
  const result = schema.safeParse(data);
  if (!result.success) {
    // Production: ilova ishlashda davom etadi, faqat qisqa log (audit X-8: sxema tafsiloti va
    // so'rov parametrlari konsolga chiqmaydi — faqat yo'l).
    console.error('[api] javob sxemaga mos emas', url.split('?')[0]);
    return data as T;
  }
  return result.data;
}

// --- Ochiq so'rovlar ---

/** `/api/public/...`: tokensiz, refresh'siz, `X-Segment`/`X-Client-Version`siz (F.8.4). */
async function publicRequest<T>(
  method: 'GET' | 'POST',
  path: string,
  o: PublicRequestOptions<T>,
): Promise<T> {
  const headers = new Headers();
  headers.set('Accept', 'application/json');
  headers.set('Accept-Language', localeSource());
  let body: BodyInit | undefined;
  if (o.body !== undefined) {
    if (isRawBody(o.body)) body = o.body;
    else {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(o.body);
    }
  }
  if (o.idempotencyKey) headers.set('Idempotency-Key', o.idempotencyKey);

  const url = buildUrl(PUBLIC_BASE, path, o.query);
  const res = await perform({
    method,
    url,
    headers,
    body,
    signal: o.signal,
    keepalive: o.keepalive ?? false,
    responseType: 'json',
  });
  if (res.ok) return validate(res.data, o.schema, url);
  throw toApiError(res);
}

export function publicGet<T>(path: string, o: PublicRequestOptions<T> = {}): Promise<T> {
  return publicRequest<T>('GET', path, o);
}

export function publicPost<T>(path: string, o: PublicRequestOptions<T> = {}): Promise<T> {
  return publicRequest<T>('POST', path, o);
}
