import { prisma } from '../../../lib/prisma.js';
import { HttpError, httpRequest, type HttpBody } from '../core/http.js';
import {
  findActiveByKind,
  loadSecrets,
  type IntegrationRow,
} from '../core/integrations.service.js';
import { pauseAccount, takeTokens } from '../core/rateLimit.js';
import { getSetting } from '../../settings/settings.service.js';

/**
 * Telegram Bot API mijozi (9.4, 9.14). Hamma chaqiruv `core/http.ts` orqali: vaqt chegarasi,
 * sandbox'da tarmoq yo'q, logda token yo'q (`safeUrl` `/bot{token}` ni yashiradi).
 */

export const TG_API_BASE = 'https://api.telegram.org';
export const TG_PROVIDER = 'telegram';

/** Bot API `ok: false` javobi. `retryAfter` — `429`dagi `parameters.retry_after`. */
export class TgApiError extends Error {
  constructor(
    readonly status: number,
    readonly description: string,
    readonly retryAfter?: number,
  ) {
    super(`telegram ${status}: ${description}`);
    this.name = 'TgApiError';
  }
  get blocked(): boolean {
    return (
      this.status === 403 && /blocked|deactivated|kicked|chat not found/i.test(this.description)
    );
  }
}

interface TgEnvelope<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
  parameters?: { retry_after?: number };
}

export interface BotCallOptions {
  /** `429`da shu ulanish navbati `retry_after` ga to'xtatiladi. */
  integrationId?: string;
  timeoutMs?: number;
}

/** `POST /bot{token}/{method}` (JSON yoki multipart). */
export async function callBot<T = unknown>(
  token: string,
  method: string,
  params?: Record<string, unknown> | FormData,
  o: BotCallOptions = {},
): Promise<T> {
  const isForm = params instanceof FormData;
  const body: HttpBody | undefined = params
    ? isForm
      ? params
      : JSON.stringify(params)
    : undefined;
  const res = await httpRequest(
    {
      method: 'POST',
      url: `${TG_API_BASE}/bot${token}/${method}`,
      headers: isForm ? {} : { 'content-type': 'application/json' },
      ...(body !== undefined ? { body } : {}),
    },
    { provider: TG_PROVIDER, timeoutMs: o.timeoutMs ?? 15_000 },
  );
  let env: TgEnvelope<T>;
  try {
    env = res.json<TgEnvelope<T>>();
  } catch {
    throw new TgApiError(res.status, 'invalid json');
  }
  if (res.status === 200 && env?.ok) return env.result as T;
  const retryAfter = env?.parameters?.retry_after;
  if (res.status === 429 && retryAfter && o.integrationId) {
    await pauseAccount(o.integrationId, retryAfter);
  }
  throw new TgApiError(env?.error_code ?? res.status, env?.description ?? 'error', retryAfter);
}

/** Fayl yuklab olish (`/file/bot{token}/{path}`). */
export async function downloadBotFile(token: string, filePath: string): Promise<Buffer> {
  const res = await httpRequest(
    { method: 'GET', url: `${TG_API_BASE}/file/bot${token}/${filePath}` },
    { provider: TG_PROVIDER, timeoutMs: 60_000 },
  );
  if (res.status !== 200) throw new TgApiError(res.status, 'file download failed');
  return res.body;
}

export interface TgUser {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
}

/** Faol bot ulanishi va tokeni (yo'q bo'lsa `null`). */
export async function getBot(): Promise<{ row: IntegrationRow; token: string } | null> {
  const row = await findActiveByKind('TELEGRAM_BOT');
  if (!row) return null;
  const token = (await loadSecrets(row))['botToken'];
  return token ? { row, token } : null;
}

export async function getBotById(
  integrationId: string,
): Promise<{ row: IntegrationRow; token: string } | null> {
  const row = await prisma.integration.findFirst({
    where: { id: integrationId, kind: 'TELEGRAM_BOT', deletedAt: null },
  });
  if (!row) return null;
  const token = (await loadSecrets(row))['botToken'];
  return token ? { row, token } : null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Rate limit (9.4.6, 9.14.2): bot bo'yicha 30/s, chatga 1/s (`integrations.rateLimits`).
 * `maxWaitMs` dan ko'p kutish kerak bo'lsa `false` (chaqiruvchi keyinroq qayta uradi).
 */
export async function waitRateLimit(
  integrationId: string,
  chatId: string,
  maxWaitMs = 3_000,
): Promise<boolean> {
  const rl = await getSetting('integrations.rateLimits');
  const started = Date.now();
  for (;;) {
    const wait = await takeTokens([
      { key: `tgbot:${integrationId}`, perSec: rl.telegramBotPerSec },
      { key: `tgchat:${integrationId}:${chatId}`, perSec: rl.telegramPerChatPerSec },
    ]);
    if (wait <= 0) return true;
    if (Date.now() - started + wait > maxWaitMs) return false;
    await sleep(wait);
  }
}

export const isHttpError = (e: unknown): e is HttpError => e instanceof HttpError;

/** Markdown belgilari olib tashlanadi (9.4.6: `*` va `_`, `parse_mode` ishlatilmaydi). */
export function stripMarkdown(text: string): string {
  return text.replace(/[*_]/g, '');
}

/** Matnni `max` belgidan bo'laklash (iloji bo'lsa qator yoki bo'shliqda). */
export function splitText(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(' ', max);
    if (cut < max * 0.5) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^[\n ]/, '');
  }
  if (rest.length || !out.length) out.push(rest);
  return out;
}
