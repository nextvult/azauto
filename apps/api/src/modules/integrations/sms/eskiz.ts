import type { FailReason } from '@azauto/shared';
import { env } from '../../../config/env.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { getSetting } from '../../settings/settings.service.js';
import { httpRequest, HttpError, type HttpRequest, type HttpResponse } from '../core/http.js';
import {
  getIntegration,
  loadSecrets,
  patchConfig,
  recordError,
  setStatus,
  writeSecrets,
  type IntegrationRow,
} from '../core/integrations.service.js';
import { takeToken } from '../core/rateLimit.js';

/**
 * Eskiz.uz mijozi (9.9). Token (JWT, 30 kun) maxfiy qiymatlarda shifrlangan saqlanadi.
 * `401` → bir marta `PATCH /api/auth/refresh`, bo'lmasa qayta login. Yuborishda faqat ulanish
 * (`CONNECT`) xatosi qayta uriniladi; vaqt tugasa — noaniq, qayta yuborilmaydi.
 */

export const ESKIZ_BASE = 'https://notify.eskiz.uz';
const TOKEN_DAYS = 30;

export type EskizConfig = { from: string; email: string; baseUrl?: string | null };

export const baseOf = (row: Pick<IntegrationRow, 'config'>) =>
  ((row.config as EskizConfig).baseUrl || ESKIZ_BASE).replace(/\/$/, '');

const FORM = 'application/x-www-form-urlencoded';

function tokenOf(res: HttpResponse): string | null {
  try {
    const b = res.json<{ data?: { token?: unknown } }>();
    return typeof b?.data?.token === 'string' && b.data.token ? b.data.token : null;
  } catch {
    return null;
  }
}

/** Login: muvaffaqiyatsiz bo'lsa `SMS_AUTH_FAILED`. */
export async function eskizLogin(base: string, email: string, password: string): Promise<string> {
  const res = await httpRequest(
    {
      method: 'POST',
      url: `${base}/api/auth/login`,
      headers: { accept: 'application/json', 'content-type': FORM },
      body: new URLSearchParams({ email, password }).toString(),
    },
    { provider: 'eskiz' },
  );
  const token = res.status === 200 ? tokenOf(res) : null;
  if (!token) throw new AppError('SMS_AUTH_FAILED');
  return token;
}

async function saveToken(integrationId: string, token: string): Promise<void> {
  await transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Integration" WHERE id = ${integrationId}::uuid FOR UPDATE`;
    const row = await getIntegration(integrationId, tx);
    await writeSecrets(tx, row, { token }, null);
  });
  await patchConfig(integrationId, {
    tokenExpiresAt: new Date(Date.now() + TOKEN_DAYS * 86_400_000).toISOString(),
  });
}

async function relogin(row: IntegrationRow): Promise<string> {
  const s = await loadSecrets(row.id);
  if (!s.email || !s.password) throw new AppError('INTEGRATION_SECRET_MISSING');
  try {
    const token = await eskizLogin(baseOf(row), s.email, s.password);
    await saveToken(row.id, token);
    return token;
  } catch (err) {
    if (err instanceof AppError && err.code === 'SMS_AUTH_FAILED') {
      await setStatus(row.id, 'ERROR', { code: 'SMS_AUTH_FAILED' });
    }
    throw err;
  }
}

async function refresh(row: IntegrationRow, token: string): Promise<string> {
  const res = await httpRequest(
    {
      method: 'PATCH',
      url: `${baseOf(row)}/api/auth/refresh`,
      headers: { accept: 'application/json', authorization: `Bearer ${token}` },
    },
    { provider: 'eskiz' },
  );
  const fresh = res.status === 200 ? tokenOf(res) : null;
  if (fresh) {
    await saveToken(row.id, fresh);
    return fresh;
  }
  return relogin(row);
}

/** Token bilan so'rov; `401` → yangilash va bir marta takror (so'rov qabul qilinmagan). */
export async function eskizCall(
  row: IntegrationRow,
  build: (token: string) => HttpRequest,
  o: { timeoutMs?: number } = {},
): Promise<HttpResponse> {
  const opts = { provider: 'eskiz', ...(o.timeoutMs ? { timeoutMs: o.timeoutMs } : {}) };
  let token = (await loadSecrets(row.id)).token ?? (await relogin(row));
  let res = await httpRequest(build(token), opts);
  if (res.status === 401) {
    token = await refresh(row, token);
    res = await httpRequest(build(token), opts);
  }
  return res;
}

// --- Yuborish ---

export type EskizSendResult =
  | { ok: true; eskizId: string }
  | { ok: false; reason: FailReason; retryable: boolean; ambiguous?: boolean; detail?: string };

function errText(res: HttpResponse): string {
  try {
    const b = res.json<{ message?: unknown; error?: unknown; status?: unknown }>();
    const m = b?.message ?? b?.error ?? b?.status;
    return typeof m === 'string' ? m : JSON.stringify(m ?? b ?? '');
  } catch {
    return res.text().slice(0, 300);
  }
}

/** Eskiz xatolarini 2-modul sabablariga moslash. */
export function mapEskizError(
  status: number,
  text: string,
): Exclude<EskizSendResult, { ok: true }> {
  const t = text.toLowerCase();
  if (status === 429) return { ok: false, reason: 'RATE_LIMITED', retryable: true, detail: text };
  if (/balan|баланс|недостаточно|insufficient|mablag/.test(t)) {
    return {
      ok: false,
      reason: 'INSUFFICIENT_BALANCE',
      retryable: false,
      detail: 'SMS_BALANCE_LOW',
    };
  }
  if (/night|ночн|tungi|quiet|reklama.*(vaqt|soat)|реклам.*(врем|час)/.test(t)) {
    return { ok: false, reason: 'QUIET_HOURS', retryable: false, detail: 'SMS_NIGHT_AD_BLOCKED' };
  }
  if (/moderat|модерац|template|шаблон|shablon|not approved|не одобр/.test(t)) {
    return {
      ok: false,
      reason: 'TEXT_NOT_APPROVED',
      retryable: false,
      detail: 'SMS_TEMPLATE_NOT_APPROVED',
    };
  }
  if (status >= 500) {
    return { ok: false, reason: 'PROVIDER_ERROR', retryable: true, detail: text.slice(0, 200) };
  }
  return { ok: false, reason: 'PROVIDER_ERROR', retryable: false, detail: text.slice(0, 200) };
}

export const callbackUrl = (integrationId: string, secret: string) =>
  `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}/api/hooks/eskiz/${integrationId}/${secret}`;

/** `+998XXXXXXXXX` → `998XXXXXXXXX`; O'zbekiston raqami bo'lmasa `null`. */
export function eskizPhone(e164: string | null | undefined): string | null {
  if (!e164) return null;
  const d = e164.replace(/\D/g, '');
  return /^998\d{9}$/.test(d) ? d : null;
}

const RL_MAX_WAIT_MS = 2000;

export async function eskizSend(
  row: IntegrationRow,
  mobile: string,
  text: string,
): Promise<EskizSendResult> {
  const perSec = (await getSetting('integrations.rateLimits')).smsPerSec;
  const wait = await takeToken(`sms:${row.id}`, perSec);
  if (wait > RL_MAX_WAIT_MS) return { ok: false, reason: 'RATE_LIMITED', retryable: true };
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const s = await loadSecrets(row.id);
  const from = (row.config as EskizConfig).from;
  try {
    const res = await eskizCall(row, (token) => ({
      method: 'POST',
      url: `${baseOf(row)}/api/message/sms/send`,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        mobile_phone: mobile,
        message: text,
        from,
        ...(s.callbackSecret ? { callback_url: callbackUrl(row.id, s.callbackSecret) } : {}),
      }),
    }));
    if (res.status >= 200 && res.status < 300) {
      let id: unknown;
      try {
        id = res.json<{ id?: unknown }>()?.id;
      } catch {
        id = undefined;
      }
      if (typeof id === 'string' || typeof id === 'number')
        return { ok: true, eskizId: String(id) };
      // Qabul qilingan, lekin ID yo'q — noaniq (qayta yuborilmaydi).
      return { ok: false, reason: 'UNCONFIRMED', retryable: false, ambiguous: true };
    }
    const r = mapEskizError(res.status, errText(res));
    await recordError(row.id, r.detail?.startsWith('SMS_') ? r.detail : r.reason, errText(res));
    return r;
  } catch (err) {
    if (err instanceof HttpError) {
      if (err.ambiguous) {
        return {
          ok: false,
          reason: 'NETWORK_ERROR',
          retryable: false,
          ambiguous: true,
          detail: err.kind,
        };
      }
      return { ok: false, reason: 'NETWORK_ERROR', retryable: true, detail: err.kind };
    }
    if (err instanceof AppError) {
      return { ok: false, reason: 'CHANNEL_DISCONNECTED', retryable: false, detail: err.code };
    }
    throw err;
  }
}

// --- Balans va shablonlar ---

export async function eskizBalance(row: IntegrationRow): Promise<number | null> {
  try {
    const res = await eskizCall(
      row,
      (token) => ({
        method: 'GET',
        url: `${baseOf(row)}/api/user/get-limit`,
        headers: { accept: 'application/json', authorization: `Bearer ${token}` },
      }),
      { timeoutMs: 10_000 },
    );
    if (res.status !== 200) return null;
    const b = res.json<{ data?: { balance?: unknown }; balance?: unknown }>();
    const v = Number(b?.data?.balance ?? b?.balance);
    return Number.isFinite(v) ? v : null;
  } catch (err) {
    logger.debug({ err: (err as Error)?.message }, 'Eskiz balansi olinmadi');
    return null;
  }
}

export interface EskizTemplate {
  id: string;
  text: string;
  status: string;
}

const TEMPLATES_KEY = (id: string) => `sms:eskiz:templates:${id}`;

/** Tasdiqlangan shablonlar (Redis'da 1 soat). */
export async function eskizTemplates(row: IntegrationRow): Promise<EskizTemplate[]> {
  const hit = await redis.get(TEMPLATES_KEY(row.id));
  if (hit) return JSON.parse(hit) as EskizTemplate[];
  try {
    const res = await eskizCall(
      row,
      (token) => ({
        method: 'GET',
        url: `${baseOf(row)}/api/user/templates`,
        headers: { accept: 'application/json', authorization: `Bearer ${token}` },
      }),
      { timeoutMs: 10_000 },
    );
    if (res.status !== 200) return [];
    const b = res.json<{ result?: unknown; data?: unknown }>();
    const list = (
      Array.isArray(b?.result) ? b.result : Array.isArray(b?.data) ? b.data : []
    ) as Array<Record<string, unknown>>;
    const s = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
    const items = list.map((t) => ({
      id: s(t.id),
      text: s(t.template ?? t.text),
      status: s(t.status),
    }));
    await redis.set(TEMPLATES_KEY(row.id), JSON.stringify(items), 'EX', 3600);
    return items;
  } catch {
    return [];
  }
}

export async function clearTemplatesCache(integrationId: string): Promise<void> {
  await redis.del(TEMPLATES_KEY(integrationId));
}

/** Faol Eskiz ulanishi (`CONNECTED`). */
export async function activeEskiz(): Promise<IntegrationRow | null> {
  const row = await prisma.integration.findFirst({
    where: { kind: 'SMS_ESKIZ', deletedAt: null, status: 'CONNECTED' },
    orderBy: { createdAt: 'asc' },
  });
  return row;
}
