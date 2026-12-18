import { AppError } from '../../../lib/errors.js';
import { HttpError, httpJson, type HttpResponse } from '../core/http.js';

/**
 * Claude Messages API (9.12.2) — rasmiy SDK o'rnatilmagan, `core/http` orqali (sandbox'da
 * tarmoq yopiq). Javob formati `output_config.format` (JSON sxema), `effort` `output_config`da,
 * `temperature` yuborilmaydi, prefill va majburiy `tool_choice` yo'q. `system` bloklari
 * keshlanadi (`cache_control: ephemeral`). `main` model uchun server tomonidagi zaxira.
 */

export const ANTHROPIC_URL = 'https://api.anthropic.com/v1';
export const ANTHROPIC_VERSION = '2023-06-01';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
  | { type: 'document'; source: { type: 'base64'; media_type: 'application/pdf'; data: string } };

export interface AiUsageTokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface BackendRequest {
  model: string;
  role: 'main' | 'fast';
  effort: string;
  system: string[];
  content: ContentBlock[];
  schema: Record<string, unknown>;
  timeoutMs: number;
}

export interface BackendResult {
  data: unknown;
  model: string;
  usage: AiUsageTokens;
}

/** Xato + shu chaqiruvda sarflangan token (AiUsage uchun). */
export class AiCallError extends AppError {
  constructor(
    code:
      | 'AI_BAD_RESPONSE'
      | 'AI_REFUSED'
      | 'AI_UNAVAILABLE'
      | 'AI_KEY_INVALID'
      | 'AI_NO_CREDIT'
      | 'AI_RATE_LIMITED',
    readonly usage: AiUsageTokens | null = null,
    details?: Record<string, unknown>,
  ) {
    super(code, details ? { details } : {});
  }
}

export interface AiBackend {
  call(req: BackendRequest): Promise<BackendResult>;
}

const ZERO: AiUsageTokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

interface ApiMessage {
  model?: string;
  stop_reason?: string;
  content?: Array<{ type: string; text?: string }>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
}

const usageOf = (m: ApiMessage): AiUsageTokens => ({
  input: m.usage?.input_tokens ?? 0,
  output: m.usage?.output_tokens ?? 0,
  cacheRead: m.usage?.cache_read_input_tokens ?? 0,
  cacheWrite: m.usage?.cache_creation_input_tokens ?? 0,
});

function errorOf(res: HttpResponse): AiCallError {
  let type = '';
  let message = '';
  try {
    const j = res.json<{ error?: { type?: string; message?: string } }>();
    type = j.error?.type ?? '';
    message = j.error?.message ?? '';
  } catch {
    /* JSON emas */
  }
  if (
    res.status === 401 ||
    res.status === 403 ||
    type === 'authentication_error' ||
    type === 'permission_error'
  )
    return new AiCallError('AI_KEY_INVALID');
  if (res.status === 402 || type === 'billing_error' || /credit balance/i.test(message))
    return new AiCallError('AI_NO_CREDIT');
  return new AiCallError('AI_UNAVAILABLE', null, { status: res.status, type });
}

const retryable = (res: HttpResponse) => res.status === 429 || res.status >= 500;

/** POST bilan 2 marta qayta urinish (`429`, `5xx`, ulanish xatosi), keyin `AI_UNAVAILABLE`. */
export async function anthropicRequest(
  apiKey: string,
  method: 'GET' | 'POST',
  path: string,
  body: unknown,
  o: { timeoutMs: number; beta?: string | undefined },
): Promise<HttpResponse> {
  let last: HttpResponse | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await httpJson(method, `${ANTHROPIC_URL}/${path}`, body, {
        provider: 'anthropic',
        timeoutMs: o.timeoutMs,
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': ANTHROPIC_VERSION,
          ...(o.beta ? { 'anthropic-beta': o.beta } : {}),
        },
      });
      if (!retryable(res)) return res;
      last = res;
    } catch (err) {
      if (err instanceof HttpError && err.kind === 'CONNECT' && attempt < 2) continue;
      throw new AiCallError('AI_UNAVAILABLE', null, {
        reason: err instanceof HttpError ? err.kind : 'NETWORK',
      });
    }
    if (attempt < 2) await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
  }
  throw errorOf(last!);
}

export function claudeBackend(apiKey: string): AiBackend {
  return {
    async call(req) {
      const system = req.system
        .filter((t) => t.trim())
        .map((text) => ({ type: 'text', text, cache_control: { type: 'ephemeral' } }));
      const res = await anthropicRequest(
        apiKey,
        'POST',
        'messages',
        {
          model: req.model,
          max_tokens: 16_000,
          system,
          messages: [{ role: 'user', content: req.content }],
          output_config: {
            format: { type: 'json_schema', schema: req.schema },
            effort: req.effort,
          },
          ...(req.role === 'main' ? { fallbacks: 'default' } : {}),
        },
        { timeoutMs: req.timeoutMs, beta: req.role === 'main' ? FALLBACK_BETA : undefined },
      );
      if (res.status >= 400) throw errorOf(res);
      const m = res.json<ApiMessage>();
      const usage = usageOf(m);
      if (m.stop_reason === 'refusal') throw new AiCallError('AI_REFUSED', usage);
      if (m.stop_reason === 'max_tokens')
        throw new AiCallError('AI_BAD_RESPONSE', usage, { reason: 'MAX_TOKENS' });
      const text = (m.content ?? [])
        .filter((b) => b.type === 'text')
        .map((b) => b.text ?? '')
        .join('');
      try {
        return { data: JSON.parse(text) as unknown, model: m.model ?? req.model, usage };
      } catch {
        throw new AiCallError('AI_BAD_RESPONSE', usage, { reason: 'NOT_JSON' });
      }
    },
  };
}

/** `POST /ai/test`: `models.retrieve(main)` va 1 tokenli so'rov. */
export async function testClaudeKey(apiKey: string, model: string): Promise<void> {
  const r = await anthropicRequest(
    apiKey,
    'GET',
    `models/${encodeURIComponent(model)}`,
    undefined,
    {
      timeoutMs: 15_000,
    },
  );
  if (r.status >= 400) throw errorOf(r);
  const m = await anthropicRequest(
    apiKey,
    'POST',
    'messages',
    { model, max_tokens: 1, messages: [{ role: 'user', content: 'ping' }] },
    { timeoutMs: 30_000 },
  );
  if (m.status >= 400) throw errorOf(m);
}

export const ZERO_USAGE = ZERO;
