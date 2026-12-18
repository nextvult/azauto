import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../../../lib/errors.js';
import { registerHealthCheck } from '../../../lib/registries.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { registerIntegrationJob, registerVerifier } from '../core/registry.js';
import { onecEnabled, onecHealth, onecStatus, onecTick, runOneCSync, testOneC } from './sync.js';

/**
 * 1C (9.18, o'chiq holatda yetkaziladi).
 * - `onecAdminRouter` → `/api/v1/integrations` (`/onec/status`, `/onec/sync`, `/onec/test`).
 */
export const onecAdminRouter = Router();
const h = (fn: RequestHandler): RequestHandler => fn;
const manage = requirePermission('integrations.manage');

const syncReq = {
  body: z.object({ kind: z.enum(['PRODUCTS', 'VEHICLES']).default('PRODUCTS') }).strict(),
};

onecAdminRouter.get(
  '/onec/status',
  manage,
  h(async (_req, res) => {
    res.json(await onecStatus());
  }),
);

onecAdminRouter.post(
  '/onec/sync',
  manage,
  validate(syncReq),
  h(async (req, res) => {
    const { body } = validated(req, syncReq);
    if (!(await onecEnabled())) throw new AppError('ONEC_DISABLED');
    res.json(await runOneCSync(body.kind));
  }),
);

onecAdminRouter.post(
  '/onec/test',
  manage,
  h(async (_req, res) => {
    await testOneC();
    res.json({ ok: true });
  }),
);

let registered = false;

export function registerOnec(): void {
  if (registered) return;
  registered = true;
  registerVerifier('ONEC', async () => {
    await testOneC();
    return { ok: true };
  });
  registerIntegrationJob({
    name: 'onec.tick',
    everyMs: 60_000,
    attempts: 1,
    handler: () => onecTick(),
  });
  registerHealthCheck({
    key: 'catalog.1c',
    group: 'integrations',
    external: true,
    ignorable: true,
    run: ({ now }) => onecHealth(now),
  });
}
