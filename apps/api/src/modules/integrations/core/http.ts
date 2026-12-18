import { integrationsMode } from '../../../config/env.js';
import { logger } from '../../../lib/logger.js';

/**
 * Tashqi HTTP chaqiruvlarining yagona joyi (9.2.4): vaqt chegarasi, faqat ulanish bosqichidagi
 * xatoda qayta urinish (so'rov hali yetib bormagan), xatolarni tasniflash, logda kalit/token yo'q.
 *
 * `INTEGRATIONS_MODE` `sandbox`/`off` bo'lsa **hech narsa tarmoqqa chiqmaydi**: `ExternalBlocked`
 * xatosi tashlanadi (9.2.7). Testlar `setHttpTransport` bilan soxta transport qo'yadi va
 * `forceLive` bilan sandbox'ni chetlab o'tadi (tashqi tarmoqqa baribir chiqilmaydi).
 */

export type HttpBody = string | Buffer | Uint8Array | URLSearchParams | FormData;

export interface HttpRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  body?: HttpBody;
}

export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
  text(): string;
  json<T = unknown>(): T;
}

export type HttpTransport = (req: HttpRequest, signal: AbortSignal) => Promise<HttpResponse>;

export type HttpErrorKind =
  /** Ulanish o'rnatilmadi (DNS, rad etildi, TLS): so'rov yetib bormagan — qayta yuborish xavfsiz. */
  | 'CONNECT'
  /** Javob kutish paytida vaqt tugadi: noaniq (`ambiguous`). */
  | 'TIMEOUT'
  /** Ulanish o'rnatilgach uzildi: noaniq. */
  | 'NETWORK'
  /** Sandbox/off: tarmoqqa chiqish taqiqlangan. */
  | 'BLOCKED';

export class HttpError extends Error {
  constructor(
    readonly kind: HttpErrorKind,
    readonly provider: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
  /** So'rov provayderga yetib borgan bo'lishi mumkinmi. */
  get ambiguous(): boolean {
    return this.kind === 'TIMEOUT' || this.kind === 'NETWORK';
  }
}

const CONNECT_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'UND_ERR_CONNECT_TIMEOUT',
]);

function makeResponse(status: number, headers: Record<string, string>, body: Buffer): HttpResponse {
  return {
    status,
    headers,
    body,
    text: () => body.toString('utf8'),
    json: <T>() => JSON.parse(body.toString('utf8') || 'null') as T,
  };
}

const fetchTransport: HttpTransport = async (req, signal) => {
  const res = await fetch(req.url, {
    method: req.method,
    headers: req.headers ?? {},
    ...(req.body !== undefined ? { body: req.body as never } : {}),
    signal,
    redirect: 'manual',
  });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
  return makeResponse(res.status, headers, Buffer.from(await res.arrayBuffer()));
};

let transport: HttpTransport = fetchTransport;
let forceLive = false;

/** Faqat testlar: soxta transport (tashqi tarmoq yo'q). `null` — asl `fetch`. */
export function setHttpTransport(t: HttpTransport | null, opts: { forceLive?: boolean } = {}) {
  transport = t ?? fetchTransport;
  forceLive = t ? (opts.forceLive ?? false) : false;
}

/** Testlar uchun javob yasash yordamchisi. */
export function fakeResponse(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): HttpResponse {
  const buf = Buffer.isBuffer(body)
    ? body
    : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  return makeResponse(status, { 'content-type': 'application/json', ...headers }, buf);
}

/** Hozir tashqariga chiqish mumkinmi (`live` rejim yoki testdagi `forceLive`). */
export function externalAllowed(): boolean {
  return forceLive || integrationsMode() === 'live';
}

/** Logga yoziladigan manzil: query va yo'ldagi tokenlar olib tashlanadi. */
export function safeUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname
      .replace(/\/bot\d+:[^/]+/g, '/bot[maxfiy]')
      .replace(/\/(hooks\/eskiz\/[^/]+)\/[^/]+/g, '/$1/[maxfiy]');
    return `${u.protocol}//${u.host}${path}`;
  } catch {
    return '[url]';
  }
}

function errorCode(err: unknown): string | undefined {
  const e = err as { code?: string; cause?: { code?: string; cause?: { code?: string } } };
  return e?.cause?.code ?? e?.cause?.cause?.code ?? e?.code;
}

export interface HttpCallOptions {
  /** Log va xato uchun provayder nomi (`telegram`, `eskiz`, `meta`…). */
  provider: string;
  timeoutMs?: number;
  /** Faqat `CONNECT` xatosida qayta urinishlar soni (standart 2). */
  connectRetries?: number;
}

export async function httpRequest(req: HttpRequest, o: HttpCallOptions): Promise<HttpResponse> {
  if (!externalAllowed()) {
    throw new HttpError('BLOCKED', o.provider, `tashqi chaqiruv o'chiq (${integrationsMode()})`);
  }
  const timeoutMs = o.timeoutMs ?? 15_000;
  const retries = o.connectRetries ?? 2;
  for (let attempt = 0; ; attempt++) {
    const started = Date.now();
    try {
      const res = await transport(req, AbortSignal.timeout(timeoutMs));
      logger.debug(
        {
          provider: o.provider,
          method: req.method,
          url: safeUrl(req.url),
          status: res.status,
          ms: Date.now() - started,
        },
        'tashqi HTTP',
      );
      return res;
    } catch (err) {
      if (err instanceof HttpError) throw err;
      const name = (err as { name?: string })?.name;
      const code = errorCode(err);
      const kind: HttpErrorKind =
        name === 'TimeoutError' || name === 'AbortError'
          ? 'TIMEOUT'
          : code && CONNECT_CODES.has(code)
            ? 'CONNECT'
            : 'NETWORK';
      logger.warn(
        { provider: o.provider, method: req.method, url: safeUrl(req.url), kind, code, attempt },
        'tashqi HTTP xato',
      );
      if (kind === 'CONNECT' && attempt < retries) {
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
        continue;
      }
      throw new HttpError(kind, o.provider, `${o.provider}: ${kind}${code ? ` (${code})` : ''}`);
    }
  }
}

/** JSON so'rov qisqartmasi. */
export function httpJson(
  method: HttpRequest['method'],
  url: string,
  body: unknown,
  o: HttpCallOptions & { headers?: Record<string, string> },
): Promise<HttpResponse> {
  return httpRequest(
    {
      method,
      url,
      headers: { 'content-type': 'application/json', accept: 'application/json', ...o.headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    },
    o,
  );
}

/** `Retry-After` (soniya) yoki `null`. */
export function retryAfterSec(res: HttpResponse): number | null {
  const v = res.headers['retry-after'];
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.ceil(n) : null;
}
