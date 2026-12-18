import { logger } from '../../../lib/logger.js';
import { getSetting } from '../../settings/settings.service.js';
import { HttpError, httpRequest, type HttpResponse } from '../core/http.js';
import { pauseAccount } from '../core/rateLimit.js';
import { hmacSha256Hex } from '../core/signature.js';

/**
 * `MetaGraphClient` (9.6.1): har so'rovga `appsecret_proof` (token bilan HMAC-SHA256),
 * versiya `Setting meta.graphVersion`dan, xato kodlari tasniflanadi, `X-App-Usage` /
 * `X-Business-Use-Case-Usage` 90% dan oshsa akkaunt 5 daqiqa sekinlashtiriladi.
 */

export type GraphErrorClass = 'AUTH' | 'RETRYABLE' | 'PERMANENT' | 'OTHER';

const RETRYABLE_CODES = new Set([4, 17, 32, 613, 80007]);
const PERMANENT_CODES = new Set([10, 200]);

export function classifyGraphError(code: number | undefined, status: number): GraphErrorClass {
  if (code === 190) return 'AUTH';
  if (code !== undefined && RETRYABLE_CODES.has(code)) return 'RETRYABLE';
  if (code !== undefined && (PERMANENT_CODES.has(code) || (code >= 200 && code <= 299)))
    return 'PERMANENT';
  if (status === 429 || status >= 500) return 'RETRYABLE';
  return 'OTHER';
}

export class GraphError extends Error {
  readonly cls: GraphErrorClass;
  constructor(
    readonly status: number,
    readonly code: number | undefined,
    readonly subcode: number | undefined,
    message: string,
  ) {
    super(message);
    this.cls = classifyGraphError(code, status);
  }
}

export type GraphHost = 'facebook' | 'instagram';

export interface GraphCtx {
  token: string;
  /** Berilsa `appsecret_proof` qo'shiladi (Instagram Login tokenida ishlatilmaydi). */
  appSecret?: string | null;
  host?: GraphHost;
  /** Usage sarlavhasi 90% dan oshsa shu ulanish navbati sekinlashtiriladi. */
  integrationId?: string | null;
}

const HOSTS: Record<GraphHost, string> = {
  facebook: 'https://graph.facebook.com',
  instagram: 'https://graph.instagram.com',
};

export async function graphVersion(): Promise<string> {
  return getSetting('meta.graphVersion');
}

/** Sarlavhadagi eng katta foiz (`call_count`, `total_time`, `total_cputime`). */
export function usagePercent(headers: Record<string, string>): number {
  let max = 0;
  const scan = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach(scan);
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x === 'number' && /count|time|cputime/.test(k)) max = Math.max(max, x);
      else scan(x);
    }
  };
  for (const h of ['x-app-usage', 'x-business-use-case-usage']) {
    const raw = headers[h];
    if (!raw) continue;
    try {
      scan(JSON.parse(raw));
    } catch {
      /* noto'g'ri sarlavha — e'tiborsiz */
    }
  }
  return max;
}

interface GraphOpts {
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** To'liq URL (masalan media yuklab olish) — versiya va host qo'shilmaydi. */
  absolute?: boolean;
  timeoutMs?: number;
}

function buildUrl(path: string, ctx: GraphCtx, version: string, o: GraphOpts): string {
  const base = o.absolute
    ? path
    : `${HOSTS[ctx.host ?? 'facebook']}/${version}/${path.replace(/^\//, '')}`;
  const u = new URL(base);
  for (const [k, v] of Object.entries(o.query ?? {})) {
    if (v !== undefined) u.searchParams.set(k, String(v));
  }
  if (ctx.appSecret) u.searchParams.set('appsecret_proof', hmacSha256Hex(ctx.appSecret, ctx.token));
  return u.toString();
}

async function afterResponse(res: HttpResponse, ctx: GraphCtx) {
  const pct = usagePercent(res.headers);
  if (pct >= 90 && ctx.integrationId) {
    logger.warn({ integrationId: ctx.integrationId, pct }, 'Meta limiti 90% dan oshdi');
    await pauseAccount(ctx.integrationId, 300).catch(() => undefined);
  }
}

function toError(res: HttpResponse): GraphError {
  let code: number | undefined;
  let subcode: number | undefined;
  let message = `HTTP ${res.status}`;
  try {
    const j = res.json<{ error?: { code?: number; error_subcode?: number; message?: string } }>();
    code = j.error?.code;
    subcode = j.error?.error_subcode;
    if (j.error?.message) message = j.error.message.slice(0, 300);
  } catch {
    /* JSON emas */
  }
  return new GraphError(res.status, code, subcode, message);
}

/** Graph API chaqiruvi. Xato: `GraphError` (javob bor) yoki `HttpError` (tarmoq). */
export async function graph<T = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  ctx: GraphCtx,
  o: GraphOpts = {},
): Promise<T> {
  const version = await graphVersion();
  const url = buildUrl(path, ctx, version, o);
  const res = await httpRequest(
    {
      method,
      url,
      headers: {
        authorization: `Bearer ${ctx.token}`,
        accept: 'application/json',
        ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}),
    },
    { provider: 'meta', ...(o.timeoutMs ? { timeoutMs: o.timeoutMs } : {}) },
  );
  await afterResponse(res, ctx);
  if (res.status >= 400) throw toError(res);
  try {
    return res.json<T>();
  } catch {
    return {} as T;
  }
}

/** Xom javob (media yuklab olish). */
export async function graphRaw(url: string, ctx: GraphCtx): Promise<HttpResponse> {
  const res = await httpRequest(
    { method: 'GET', url, headers: { authorization: `Bearer ${ctx.token}` } },
    { provider: 'meta', timeoutMs: 60_000 },
  );
  if (res.status >= 400) throw toError(res);
  return res;
}

export const isNetworkError = (e: unknown): e is HttpError => e instanceof HttpError;
