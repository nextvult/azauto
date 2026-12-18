import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { actorOf, authenticate } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { requireVisibleClient } from '../../conversations/inbox.service.js';
import { getIntegrationCached, loadSecrets } from '../core/integrations.service.js';
import { verifyTelegramSecret } from '../core/signature.js';
import type { TgUpdate } from './business.js';
import { connectTelegramBot } from './connect.js';
import { createHandoff, tgLinkSmsText } from './handoff.js';
import { intakeTelegramUpdate } from './inbox.js';
import { createLinkToken, listStaffLinks, unlinkStaff } from './staff.js';

const h = (fn: RequestHandler): RequestHandler => fn;
const uuid = z.uuid();
const idParams = z.object({ id: uuid });

// =====================================================================
// Webhook: `POST /api/hooks/telegram/:id` (9.2.3, 9.4)
// =====================================================================

export const telegramHooksRouter = Router();
telegramHooksRouter.post(
  '/:id',
  h(async (req, res) => {
    const id = String(req.params.id);
    const row = await getIntegrationCached(id);
    if (!row || row.deletedAt || row.kind !== 'TELEGRAM_BOT') {
      res.status(404).end();
      return;
    }
    const secret = (await loadSecrets(row))['webhookSecret'];
    const header = req.headers['x-telegram-bot-api-secret-token'];
    if (!secret || !verifyTelegramSecret(typeof header === 'string' ? header : undefined, secret)) {
      res.status(401).end();
      return;
    }
    const update = req.body as TgUpdate;
    if (req.rawBodyInvalidJson || typeof update?.update_id !== 'number') {
      // Telegram qayta yubormasin: noto'g'ri tana yutiladi.
      res.status(200).end();
      return;
    }
    await intakeTelegramUpdate(row.id, update);
    res.status(200).end();
  }),
);

// =====================================================================
// Admin: `/api/v1/integrations/telegram-bot` (integrationsRouter `authenticate` qiladi)
// =====================================================================

export const telegramAdminRouter = Router();
const connectReq = {
  body: z
    .object({
      botToken: z
        .string()
        .trim()
        .regex(/^\d{3,15}:[A-Za-z0-9_-]{20,100}$/),
    })
    .strict(),
};
telegramAdminRouter.post(
  '/telegram-bot',
  requirePermission('integrations.manage'),
  validate(connectReq),
  h(async (req, res) => {
    const { body } = validated(req, connectReq);
    res.status(201).json(await connectTelegramBot(body.botToken, actorOf(req)));
  }),
);

// =====================================================================
// Xodimlar boti: `/api/v1/telegram` (9.14.1)
// =====================================================================

export const telegramStaffRouter = Router();
telegramStaffRouter.use(authenticate);
const linkTokenReq = { body: z.object({ userId: uuid.optional() }).strict() };
telegramStaffRouter.post(
  '/link-tokens',
  validate(linkTokenReq),
  h(async (req, res) => {
    const { body } = validated(req, linkTokenReq);
    res.status(201).json(await createLinkToken(actorOf(req), body.userId));
  }),
);
telegramStaffRouter.delete(
  '/link',
  h(async (req, res) => {
    const actor = actorOf(req);
    await unlinkStaff(actor.userId, actor);
    res.status(204).end();
  }),
);
telegramStaffRouter.get(
  '/links',
  requirePermission('telegram.linkOthers'),
  h(async (_req, res) => {
    res.json(await listStaffLinks());
  }),
);

// `/api/v1/users/:id/telegram-link` (admin)
export const userTelegramRouter = Router();
userTelegramRouter.delete(
  '/:id/telegram-link',
  authenticate,
  requirePermission('telegram.linkOthers'),
  validate({ params: idParams }),
  h(async (req, res) => {
    const { params } = validated(req, { params: idParams });
    await unlinkStaff(params.id, actorOf(req));
    res.status(204).end();
  }),
);

// =====================================================================
// Mijoz: «Telegram'da yozish» havolasi (9.4.5) va SMS qoralamasi (9.5.6)
// =====================================================================

export const clientTelegramRouter = Router();
const handoffReq = {
  params: idParams,
  body: z.object({ accountId: uuid.optional() }).strict(),
};
clientTelegramRouter.post(
  '/:id/telegram-handoff',
  authenticate,
  validate(handoffReq),
  h(async (req, res) => {
    const { params, body } = validated(req, handoffReq);
    const actor = actorOf(req);
    const client = await requireVisibleClient(actor, params.id);
    const link = await createHandoff(client, actor, { accountId: body.accountId ?? null });
    res.status(201).json({
      code: link.code,
      url: link.url,
      expiresAt: link.expiresAt.toISOString(),
      accountId: link.accountId,
    });
  }),
);
const draftReq = { params: idParams, query: z.object({ accountId: uuid.optional() }) };
clientTelegramRouter.get(
  '/:id/telegram-link-sms-draft',
  authenticate,
  validate(draftReq),
  h(async (req, res) => {
    const { params, query } = validated(req, draftReq);
    const actor = actorOf(req);
    const client = await requireVisibleClient(actor, params.id);
    const link = await createHandoff(client, actor, { accountId: query.accountId ?? null });
    res.json({
      text: (await tgLinkSmsText(link.url)) ?? link.url,
      url: link.url,
      code: link.code,
      expiresAt: link.expiresAt.toISOString(),
    });
  }),
);
