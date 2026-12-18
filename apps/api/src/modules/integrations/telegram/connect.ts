import { randomBytes } from 'node:crypto';
import { env } from '../../../config/env.js';
import type { Actor, ServiceActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { transaction } from '../../../lib/prisma.js';
import type { CheckResult } from '../../../lib/registries.js';
import { HttpError } from '../core/http.js';
import {
  createIntegration,
  getIntegration,
  invalidateIntegration,
  listByKind,
  loadSecrets,
  setStatus,
  toView,
  writeSecrets,
  type IntegrationRow,
} from '../core/integrations.service.js';
import type { VerifyResult } from '../core/registry.js';
import { callBot, TgApiError, type TgUser } from './botApi.js';

/** Bot ulanishi (9.4.2): `getMe` → maxfiy saqlash → `setWebhook`. */

export const TG_ALLOWED_UPDATES = [
  'message',
  'edited_message',
  'callback_query',
  'business_connection',
  'business_message',
  'edited_business_message',
  'deleted_business_messages',
] as const;

export function webhookUrl(integrationId: string): string {
  return `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}/api/hooks/telegram/${integrationId}`;
}

async function getMe(token: string): Promise<TgUser> {
  try {
    return await callBot<TgUser>(token, 'getMe');
  } catch (err) {
    if (err instanceof HttpError && err.kind === 'BLOCKED') {
      throw new AppError('INTEGRATION_DISABLED', { details: { reason: 'INTEGRATIONS_MODE' } });
    }
    throw new AppError('TG_BOT_TOKEN_INVALID');
  }
}

async function setWebhook(row: IntegrationRow, token: string, secret: string): Promise<void> {
  await callBot(
    token,
    'setWebhook',
    {
      url: webhookUrl(row.id),
      secret_token: secret,
      allowed_updates: TG_ALLOWED_UPDATES,
      drop_pending_updates: false,
    },
    { integrationId: row.id },
  );
}

/**
 * `POST /api/v1/integrations/telegram-bot { botToken }`. Bot bitta (9.4.1): mavjud ulanish bo'lsa
 * token almashtiriladi va webhook qayta o'rnatiladi (yangi qator yaratilmaydi).
 */
export async function connectTelegramBot(botToken: string, actor: Actor) {
  const me = await getMe(botToken);
  if (!/^https:\/\//i.test(env.PUBLIC_BASE_URL)) throw new AppError('TG_WEBHOOK_URL_INVALID');
  const webhookSecret = randomBytes(32).toString('hex');
  const cfg = { username: me.username ?? null, botId: String(me.id) };
  const name = me.username ? `@${me.username}` : String(me.id);
  const existing = (await listByKind('TELEGRAM_BOT'))[0] ?? null;
  let oldToken: string | null = null;
  let row: IntegrationRow;
  if (existing) {
    oldToken = (await loadSecrets(existing))['botToken'] ?? null;
    row = await transaction(async (tx) => {
      const cur = await getIntegration(existing.id, tx);
      await writeSecrets(tx, cur, { botToken, webhookSecret }, actor);
      return tx.integration.update({
        where: { id: cur.id },
        data: {
          name,
          externalId: cfg.botId,
          config: { ...((cur.config ?? {}) as Record<string, unknown>), ...cfg },
          version: { increment: 1 },
        },
      });
    });
  } else {
    row = await createIntegration(
      {
        kind: 'TELEGRAM_BOT',
        name,
        externalId: cfg.botId,
        config: cfg,
        secrets: { botToken, webhookSecret },
      },
      actor,
    );
  }
  await invalidateIntegration(row.id);
  try {
    await setWebhook(row, botToken, webhookSecret);
  } catch (err) {
    const description = err instanceof TgApiError ? err.description : String(err);
    await setStatus(row.id, 'ERROR', { code: 'TG_SET_WEBHOOK_FAILED', text: description });
    throw new AppError('INTEGRATION_VERIFY_FAILED', { details: { description } });
  }
  // Boshqa bot tokeni bo'lsa eski botning webhook'i olib tashlanadi.
  if (oldToken && oldToken !== botToken && !oldToken.startsWith(`${cfg.botId}:`)) {
    await callBot(oldToken, 'deleteWebhook', {}).catch((e: unknown) =>
      logger.warn({ e }, 'eski bot webhook olib tashlanmadi'),
    );
  }
  await setStatus(row.id, 'CONNECTED');
  await invalidateIntegration(row.id);
  return toView(await getIntegration(row.id));
}

export async function verifyTelegramBot(row: IntegrationRow): Promise<VerifyResult> {
  const token = (await loadSecrets(row))['botToken'];
  if (!token) return { ok: false, code: 'INTEGRATION_SECRET_MISSING' };
  try {
    const me = await callBot<TgUser>(token, 'getMe');
    return { ok: true, details: { username: me.username ?? null, botId: me.id } };
  } catch (err) {
    if (err instanceof HttpError) return { ok: false, code: 'INTEGRATION_VERIFY_FAILED' };
    return { ok: false, code: 'TG_BOT_TOKEN_INVALID' };
  }
}

export async function disconnectTelegramBot(row: IntegrationRow, _actor: ServiceActor) {
  const token = (await loadSecrets(row))['botToken'];
  if (token) await callBot(token, 'deleteWebhook', { drop_pending_updates: false });
}

/** `channels.telegramBot` (9.21): `getWebhookInfo`. */
export async function telegramBotHealth(now: Date): Promise<CheckResult> {
  const row = (await listByKind('TELEGRAM_BOT'))[0];
  if (!row) return { status: 'OFF', code: 'NOT_CONNECTED' };
  const token = (await loadSecrets(row))['botToken'];
  if (!token) return { status: 'CRIT', code: 'TG_BOT_TOKEN_INVALID' };
  try {
    const info = await callBot<{
      url?: string;
      last_error_date?: number;
      last_error_message?: string;
      pending_update_count?: number;
    }>(token, 'getWebhookInfo');
    const params = { pending: info.pending_update_count ?? 0 };
    if (info.last_error_date && now.getTime() - info.last_error_date * 1000 < 3_600_000) {
      return {
        status: 'WARN',
        code: 'TG_WEBHOOK_ERROR',
        params: { ...params, error: info.last_error_message ?? '' },
      };
    }
    if (!info.url) return { status: 'WARN', code: 'TG_WEBHOOK_NOT_SET', params };
    return { status: 'OK', code: 'OK', params };
  } catch (err) {
    if (err instanceof TgApiError && (err.status === 401 || err.status === 404)) {
      return { status: 'CRIT', code: 'TG_BOT_TOKEN_INVALID' };
    }
    return { status: 'WARN', code: 'TG_UNREACHABLE' };
  }
}
