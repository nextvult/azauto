import { randomUUID } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { integrationsMode } from '../../../../config/env.js';
import { prisma, transaction } from '../../../../lib/prisma.js';
import { redis } from '../../../../lib/redis.js';
import { registerHealthCheck, type CheckResult } from '../../../../lib/registries.js';
import { actorOf } from '../../../../middleware/auth.js';
import { requirePermission } from '../../../../middleware/requirePermission.js';
import { validate, validated } from '../../../../middleware/validate.js';
import { lockClient, syncLastMessageStatus } from '../../../conversations/append.js';
import { registerChannelAdapter } from '../../../conversations/channels.js';
import { emitMessageUpdated, later } from '../../../conversations/conv.events.js';
import { enqueueOutbound } from '../../../conversations/outbound.js';
import { conversationChanged } from '../../../conversations/realtime.js';
import { config, listByKind } from '../../core/integrations.service.js';
import {
  registerDisconnector,
  registerInboxHandler,
  registerIntegrationJob,
  registerSimulator,
  registerVerifier,
} from '../../core/registry.js';
import {
  deleteAccount,
  logOutAccount,
  patchAccount,
  putApiApp,
  resyncClient,
  startAccount,
  submitCode,
  submitPassword,
  verifyAccount,
  type TelegramAccountConfig,
} from './accounts.service.js';
import { telegramAccountAdapter } from './adapter.js';
import { handleMtprotoInbox, simulateMtprotoInbound } from './inbound.js';
import { aliveKey, TG_MTPROTO_PROVIDER, tgConfig } from './shared.js';

/**
 * Telegram akkauntlari (9.5, MTProto). Doimiy ulanish alohida `tg-worker` jarayonida
 * (`src/tg-worker.ts`, `runner.ts`); api/worker faqat adapter, ulash yo'llari, inbox ishlovchisi,
 * holat tekshiruvi va tasdiqlanmagan xabarlarni qayta yuborish ishini beradi.
 * - `mtprotoAdminRouter` → `/api/v1/integrations` (`/telegram-api-app`, `/telegram-accounts*`).
 */

const h = (fn: RequestHandler): RequestHandler => fn;
const manage = requirePermission('integrations.manage');
export const mtprotoAdminRouter = Router();

const apiAppReq = {
  body: z
    .object({
      apiId: z.coerce.number().int().positive().max(2_147_483_647),
      apiHash: z
        .string()
        .trim()
        .regex(/^[0-9a-f]{32}$/i),
    })
    .strict(),
};
mtprotoAdminRouter.put(
  '/telegram-api-app',
  manage,
  validate(apiAppReq),
  h(async (req, res) => {
    const { body } = validated(req, apiAppReq);
    res.json(await putApiApp(body, actorOf(req)));
  }),
);

const startReq = {
  body: z
    .object({
      phone: z.string().trim().min(5).max(30),
      segment: z.enum(['RETAIL', 'WHOLESALE']),
    })
    .strict(),
};
mtprotoAdminRouter.post(
  '/telegram-accounts',
  manage,
  validate(startReq),
  h(async (req, res) => {
    const { body } = validated(req, startReq);
    res.status(201).json(await startAccount(body, actorOf(req)));
  }),
);

const idParams = z.object({ id: z.uuid() });
const codeReq = {
  params: idParams,
  body: z
    .object({
      code: z
        .string()
        .trim()
        .regex(/^\d{4,8}$/),
    })
    .strict(),
};
mtprotoAdminRouter.post(
  '/telegram-accounts/:id/code',
  manage,
  validate(codeReq),
  h(async (req, res) => {
    const { params, body } = validated(req, codeReq);
    res.json(await submitCode(params.id, body.code, actorOf(req)));
  }),
);

const passwordReq = {
  params: idParams,
  body: z.object({ password: z.string().min(1).max(256) }).strict(),
};
mtprotoAdminRouter.post(
  '/telegram-accounts/:id/password',
  manage,
  validate(passwordReq),
  h(async (req, res) => {
    const { params, body } = validated(req, passwordReq);
    res.json(await submitPassword(params.id, body.password, actorOf(req)));
  }),
);

const resyncReq = { params: idParams, body: z.object({ clientId: z.uuid() }).strict() };
mtprotoAdminRouter.post(
  '/telegram-accounts/:id/resync',
  manage,
  validate(resyncReq),
  h(async (req, res) => {
    const { params, body } = validated(req, resyncReq);
    res.json(await resyncClient(params.id, body.clientId));
  }),
);

const patchReq = {
  params: idParams,
  body: z
    .object({
      name: z.string().trim().min(1).max(200).optional(),
      config: z.record(z.string(), z.unknown()).optional(),
      version: z.number().int().optional(),
    })
    .strict(),
};
mtprotoAdminRouter.patch(
  '/telegram-accounts/:id',
  manage,
  validate(patchReq),
  h(async (req, res) => {
    const { params, body } = validated(req, patchReq);
    res.json(await patchAccount(params.id, body, actorOf(req)));
  }),
);

const idReq = { params: idParams };
mtprotoAdminRouter.delete(
  '/telegram-accounts/:id',
  manage,
  validate(idReq),
  h(async (req, res) => {
    const { params } = validated(req, idReq);
    await deleteAccount(params.id, actorOf(req));
    res.status(204).end();
  }),
);

// --- Tasdiqlanmagan xabarlar (9.5.5): har daqiqada, 1–20 daqiqa oldingilar, 3 martagacha ---

export const UNCONFIRMED_MAX = 3;

export async function resendUnconfirmed(now = new Date()): Promise<{ requeued: number }> {
  const rows = await prisma.message.findMany({
    where: {
      channel: 'TELEGRAM',
      direction: 'OUT',
      status: 'FAILED',
      failReason: 'UNCONFIRMED',
      createdAt: {
        gte: new Date(now.getTime() - 20 * 60_000),
        lte: new Date(now.getTime() - 60_000),
      },
    },
    select: { id: true, clientId: true },
    take: 200,
    orderBy: { createdAt: 'asc' },
  });
  let requeued = 0;
  for (const m of rows) {
    const key = `tg:unconf:${m.id}`;
    const n = await redis.incr(key);
    await redis.expire(key, 3600);
    if (n > UNCONFIRMED_MAX) continue;
    const batchId = randomUUID();
    const ok = await transaction(async (tx) => {
      await lockClient(tx, m.clientId);
      const u = await tx.message.updateMany({
        where: { id: m.id, status: 'FAILED', failReason: 'UNCONFIRMED' },
        data: { status: 'QUEUED', failReason: null, failDetail: null, failedAt: null, batchId },
      });
      if (!u.count) return false;
      await syncLastMessageStatus(tx, m.clientId, m.id, 'QUEUED');
      later(tx, () => enqueueOutbound(batchId, m.clientId, { fresh: true }));
      await emitMessageUpdated(tx, m.id, { status: 'QUEUED', failReason: null });
      conversationChanged(tx, m.clientId);
      return true;
    });
    if (ok) requeued++;
  }
  return { requeued };
}

// --- Holat (9.5.7, 9.21 `channels.telegram`) ---

export async function telegramAccountsHealth(now: Date): Promise<CheckResult | CheckResult[]> {
  const rows = (await listByKind('TELEGRAM_ACCOUNT')).filter((r) => r.status !== 'CONNECTING');
  if (!rows.length) return { status: 'OFF', code: 'NOT_CONNECTED' };
  const out: CheckResult[] = [];
  for (const r of rows) {
    const subject = config<TelegramAccountConfig>(r).phone ?? r.name;
    if (r.status === 'LOGGED_OUT') {
      out.push({ subject, status: 'CRIT', code: 'TG_ACCOUNT_LOGGED_OUT' });
      continue;
    }
    if (r.status !== 'CONNECTED') {
      out.push({ subject, status: 'CRIT', code: r.lastErrorCode ?? r.status });
      continue;
    }
    const alive = Number(await redis.get(aliveKey(r.id))) || r.connectedAt?.getTime() || 0;
    const down = now.getTime() - alive;
    const params = { downMin: Math.round(down / 60_000) };
    if (down > tgConfig.critAfterMs)
      out.push({ subject, status: 'CRIT', code: 'TG_DISCONNECTED', params });
    else if (down > tgConfig.warnAfterMs)
      out.push({ subject, status: 'WARN', code: 'TG_DISCONNECTED', params });
    else out.push({ subject, status: 'OK', code: 'OK' });
  }
  return out;
}

let registered = false;

export function registerMtproto(): void {
  if (registered) return;
  registered = true;
  registerInboxHandler(TG_MTPROTO_PROVIDER, handleMtprotoInbox);
  registerVerifier('TELEGRAM_ACCOUNT', verifyAccount);
  registerDisconnector('TELEGRAM_ACCOUNT', (row) => logOutAccount(row));
  registerSimulator('inbound-message:TELEGRAM', (body) => simulateMtprotoInbound(body));
  registerIntegrationJob({
    name: 'telegram.unconfirmed',
    everyMs: 60_000,
    attempts: 1,
    handler: () => resendUnconfirmed(),
  });
  registerHealthCheck({
    key: 'channels.telegram',
    group: 'channels',
    external: true,
    ignorable: false,
    run: ({ now }) => telegramAccountsHealth(now),
  });
  // 9.2.7: `off`da adapter ro'yxatdan o'tmaydi.
  if (integrationsMode() === 'off') return;
  registerChannelAdapter(telegramAccountAdapter);
}

export { createTgRunner, startTgRunner } from './runner.js';
export { setMtprotoFactory } from './client.js';
