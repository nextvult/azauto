import { Router, type RequestHandler } from 'express';
import { registerHealthCheck } from '../../lib/registries.js';
import { requirePermission } from '../../middleware/requirePermission.js';
import {
  registerInboxHandler,
  registerIntegrationJob,
  registerSimulator,
} from './core/registry.js';
import {
  CAPI_ATTEMPTS,
  CAPI_JOB,
  capiAdminRouter,
  registerCapiListeners,
  sendCapiEvent,
} from './meta/capi.js';
import {
  adAccountsHealth,
  listPermissionChecks,
  permissionChecksTick,
  runPermissionChecks,
} from './meta/permissions.js';
import { handleSmsInbound, simulateSmsInbound, SMS_INBOUND_PROVIDER } from './sms/simulator.js';
import { mtprotoAdminRouter, registerMtproto } from './telegram/mtproto/index.js';

/**
 * 9-modulning keyin qo'shilgan qismlari (bitta ro'yxatdan o'tish joyi):
 * - Telegram akkauntlari, MTProto (9.5) — `telegram/mtproto/`;
 * - Meta ruxsatlari tekshiruvi (9.20.1) va reklama akkauntlari holati (9.20.2) — `meta/permissions.ts`;
 * - Meta Conversions API (9.16) — `meta/capi.ts`;
 * - 1C buyurtmalari (9.18) — `onec/orders.ts` (1C sinxroni ichida);
 * - SMS kiruvchi simulyatori (9.2.7) — `sms/simulator.ts`.
 */

let registered = false;

export function registerIntegrationsExtra(): void {
  if (registered) return;
  registered = true;
  registerMtproto();

  // 9.20.1: kuniga 1 marta (ishga tushgach birinchi tikda), qo'lda `POST …/run`.
  registerIntegrationJob({
    name: 'meta.permissions',
    everyMs: 60_000,
    attempts: 1,
    handler: () => permissionChecksTick(),
  });
  // 9.20.2: 20 daqiqada holat tekshiruvi bilan.
  registerHealthCheck({
    key: 'meta.adAccount',
    group: 'billing',
    external: true,
    ignorable: true,
    run: () => adAccountsHealth(),
  });

  // 9.16: navbat, 5 marta qayta urinish.
  registerIntegrationJob({ name: CAPI_JOB, attempts: CAPI_ATTEMPTS, handler: sendCapiEvent });
  registerCapiListeners();

  registerInboxHandler(SMS_INBOUND_PROVIDER, handleSmsInbound);
  registerSimulator('inbound-message:SMS', (body) => simulateSmsInbound(body));
}

/** `/api/v1/integrations` ostidagi yo'llar (`integrationsRouter` `authenticate` qiladi). */
export const integrationsExtraRouter = Router();
const h = (fn: RequestHandler): RequestHandler => fn;
const manage = requirePermission('integrations.manage');

integrationsExtraRouter.use(mtprotoAdminRouter);
integrationsExtraRouter.use(capiAdminRouter);

integrationsExtraRouter.get(
  '/meta/permission-checks',
  manage,
  h(async (_req, res) => {
    res.json(await listPermissionChecks());
  }),
);

integrationsExtraRouter.post(
  '/meta/permission-checks/run',
  manage,
  h(async (_req, res) => {
    res.json(await runPermissionChecks());
  }),
);
