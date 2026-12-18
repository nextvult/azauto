import express, { Router, type RequestHandler } from 'express';
import {
  inboxListQuery,
  integrationIdParams,
  integrationListQuery,
  integrationPatchBody,
  integrationSecretParams,
  integrationSecretsBody,
} from '@azauto/shared';
import { integrationsMode } from '../../config/env.js';
import { actorOf, authenticate } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import { validate, validated } from '../../middleware/validate.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { aiAdminRouter } from './ai/index.js';
import {
  getIntegration,
  listIntegrations,
  putSecrets,
  setStatus,
  softDeleteIntegration,
  toView,
  updateIntegration,
} from './core/integrations.service.js';
import { getDisconnector, getSimulator, getVerifier } from './core/registry.js';
import { listInbox, retryInbox } from './core/webhook.js';
import { metaAdminRouter, metaHooksRouter } from './meta/index.js';
import { onecAdminRouter } from './onec/index.js';
import { clickHooksRouter, paymeHooksRouter, paymentsAdminRouter } from './payments/index.js';
import { smsAdminRouter, smsHooksRouter } from './sms/index.js';
import { telegramAdminRouter, telegramHooksRouter } from './telegram/index.js';
import { pbxHooksRouter, telephonyAdminRouter } from './telephony/index.js';
import { integrationsExtraRouter } from './extra.js'; // --- 9-modul (qo'shimcha) ---

const h = (fn: RequestHandler): RequestHandler => fn;

// =====================================================================
// Admin: `/api/v1/integrations` (9.23, hammasi `integrations.manage`)
// =====================================================================

export const integrationsRouter = Router();
integrationsRouter.use(authenticate);
// Provayderga xos yo'llar (`/telegram-bot`, `/sms/*`, `/meta/*`, `/payme`…) umumiy `/:id` dan oldin.
integrationsRouter.use(telegramAdminRouter);
integrationsRouter.use(smsAdminRouter);
integrationsRouter.use(paymentsAdminRouter);
integrationsRouter.use(metaAdminRouter);
integrationsRouter.use(aiAdminRouter);
integrationsRouter.use(telephonyAdminRouter);
integrationsRouter.use(onecAdminRouter);
integrationsRouter.use(integrationsExtraRouter); // --- 9-modul (qo'shimcha) ---

const listReq = { query: integrationListQuery };
integrationsRouter.get(
  '/',
  requirePermission('integrations.manage'),
  validate(listReq),
  h(async (req, res) => {
    const { query } = validated(req, listReq);
    res.json(await listIntegrations(query.kind));
  }),
);

const inboxReq = { query: inboxListQuery };
integrationsRouter.get(
  '/inbox',
  requirePermission('integrations.manage'),
  validate(inboxReq),
  h(async (req, res) => {
    const { query } = validated(req, inboxReq);
    res.json(await listInbox(query));
  }),
);

const idReq = { params: integrationIdParams };
integrationsRouter.post(
  '/inbox/:id/retry',
  requirePermission('integrations.manage'),
  validate(idReq),
  h(async (req, res) => {
    const { params } = validated(req, idReq);
    res.json(await retryInbox(params.id));
  }),
);

integrationsRouter.get(
  '/:id',
  requirePermission('integrations.manage'),
  validate(idReq),
  h(async (req, res) => {
    const { params } = validated(req, idReq);
    res.json(toView(await getIntegration(params.id)));
  }),
);

const patchReq = { params: integrationIdParams, body: integrationPatchBody };
integrationsRouter.patch(
  '/:id',
  requirePermission('integrations.manage'),
  validate(patchReq),
  h(async (req, res) => {
    const { params, body } = validated(req, patchReq);
    res.json(await updateIntegration(params.id, body, actorOf(req)));
  }),
);

const secretsReq = { params: integrationIdParams, body: integrationSecretsBody };
integrationsRouter.put(
  '/:id/secrets',
  requirePermission('integrations.manage'),
  validate(secretsReq),
  h(async (req, res) => {
    const { params, body } = validated(req, secretsReq);
    res.json(await putSecrets(params.id, body, actorOf(req)));
  }),
);

const secretReq = { params: integrationSecretParams };
integrationsRouter.delete(
  '/:id/secrets/:name',
  requirePermission('integrations.manage'),
  validate(secretReq),
  h(async (req, res) => {
    const { params } = validated(req, secretReq);
    res.json(await putSecrets(params.id, { [params.name]: null }, actorOf(req)));
  }),
);

integrationsRouter.post(
  '/:id/verify',
  requirePermission('integrations.manage'),
  validate(idReq),
  h(async (req, res) => {
    const { params } = validated(req, idReq);
    const row = await getIntegration(params.id);
    const verify = getVerifier(row.kind);
    if (!verify)
      throw new AppError('INTEGRATION_VERIFY_FAILED', { details: { reason: 'NO_VERIFIER' } });
    const r = await verify(row);
    if (r.ok) {
      if (row.status !== 'CONNECTED') await setStatus(row.id, 'CONNECTED');
    } else {
      await setStatus(row.id, 'ERROR', { code: r.code });
    }
    res.json({ ...r, integration: toView(await getIntegration(row.id)) });
  }),
);

integrationsRouter.delete(
  '/:id',
  requirePermission('integrations.manage'),
  validate(idReq),
  h(async (req, res) => {
    const { params } = validated(req, idReq);
    const actor = actorOf(req);
    const row = await getIntegration(params.id);
    const disconnect = getDisconnector(row.kind);
    if (disconnect) {
      await disconnect(row, actor).catch((err: unknown) =>
        logger.warn({ err, integrationId: row.id }, 'provayderda uzilmadi'),
      );
    }
    await softDeleteIntegration(row.id, actor);
    res.status(204).end();
  }),
);

// =====================================================================
// Simulyatsiya: `/api/v1/dev/simulate/*` (9.2.7) — faqat sandbox, `channels.simulate`
// =====================================================================

export const devRouter = Router();
devRouter.use(authenticate);
devRouter.post(
  '/simulate/:name',
  requirePermission('channels.simulate'),
  h(async (req, res) => {
    if (integrationsMode() !== 'sandbox') throw new AppError('SANDBOX_ONLY');
    const name = String(req.params.name);
    const sim = /^[a-z-]{1,40}$/.test(name) ? getSimulator(name) : undefined;
    if (!sim) throw new AppError('NOT_FOUND');
    res.json(await sim(req.body, actorOf(req)));
  }),
);

// =====================================================================
// Tashqi yo'llar: `/api/hooks/*` (9.2.3) — JWT yo'q, CORS yo'q, xom tana (5 MB)
// =====================================================================

/**
 * Xom tana `req.rawBody` da (imzo xom baytlar bo'yicha). JSON va urlencoded tana `req.body`ga
 * ham ochiladi. `PUT` (yozuv fayllari) oqim sifatida qoladi — ishlovchi o'zi o'qiydi.
 */
const rawBody: RequestHandler = (req, res, next) => {
  if (req.method === 'PUT') return next();
  express.raw({ type: () => true, limit: '5mb' })(req, res, (err?: unknown) => {
    if (err) return next(err);
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    req.rawBody = buf;
    const type = String(req.headers['content-type'] ?? '');
    req.body = {};
    if (buf.length) {
      try {
        if (type.includes('application/x-www-form-urlencoded')) {
          req.body = Object.fromEntries(new URLSearchParams(buf.toString('utf8')));
        } else if (type.includes('json') || /^[[{]/.test(buf.toString('utf8', 0, 1))) {
          req.body = JSON.parse(buf.toString('utf8')) as unknown;
        }
      } catch {
        req.body = {};
        req.rawBodyInvalidJson = true;
      }
    }
    next();
  });
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Tana JSON sifatida o'qilmadi (ishlovchi o'zi qaror qiladi). */
      rawBodyInvalidJson?: boolean;
    }
  }
}

export const hooksRouter = Router();
hooksRouter.use(rawBody);
hooksRouter.use('/telegram', telegramHooksRouter);
hooksRouter.use('/meta', metaHooksRouter);
hooksRouter.use('/eskiz', smsHooksRouter);
hooksRouter.use('/payme', paymeHooksRouter);
hooksRouter.use('/click', clickHooksRouter);
hooksRouter.use('/pbx', pbxHooksRouter);
// Topilmagan yo'l yoki ulanish: tanasiz 404 (9.2.3).
hooksRouter.use((_req, res) => {
  res.status(404).end();
});
