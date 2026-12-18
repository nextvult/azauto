import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { integrationsMode } from '../../../config/env.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { registerHealthCheck } from '../../../lib/registries.js';
import { actorOf } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { registerTranscriber } from '../../conversations/hooks.js';
import { getSetting } from '../../settings/settings.service.js';
import { enqueueIntegrationJob } from '../../../jobs/integrations.js';
import {
  createIntegration,
  getIntegration,
  patchConfig,
  setStatus,
  toView,
} from '../core/integrations.service.js';
import { registerIntegrationJob, registerVerifier } from '../core/registry.js';
import { AishaSttProvider } from './provider.js';
import {
  autoTick,
  runTranscript,
  STT_AUTO_JOB,
  STT_JOB,
  sttBalance,
  sttStatus,
  transcriber,
} from './stt.service.js';

/** Ovoz → matn (9.11): admin yo'llari `/api/v1/integrations/stt/*`. */

const h = (fn: RequestHandler): RequestHandler => fn;

export const sttAdminRouter = Router();
const connectReq = {
  body: z
    .object({ apiKey: z.string().trim().min(8).max(500), name: z.string().max(100).optional() })
    .strict(),
};
sttAdminRouter.post(
  '/stt',
  requirePermission('integrations.manage'),
  validate(connectReq),
  h(async (req, res) => {
    const { body } = validated(req, connectReq);
    const actor = actorOf(req);
    const exists = await prisma.integration.findFirst({
      where: { kind: 'STT_AISHA', deletedAt: null },
      select: { id: true },
    });
    if (exists) throw new AppError('INTEGRATION_EXISTS');
    const row = await createIntegration(
      { kind: 'STT_AISHA', name: body.name ?? 'Aisha', secrets: { apiKey: body.apiKey } },
      actor,
    );
    const v =
      integrationsMode() === 'live' ? await new AishaSttProvider(row).verify() : { ok: true };
    if (!v.ok) {
      await setStatus(row.id, 'ERROR', { code: v.code ?? 'STT_KEY_INVALID' });
      throw new AppError(v.code ?? 'STT_KEY_INVALID');
    }
    await setStatus(row.id, 'CONNECTED');
    res.status(201).json(toView(await getIntegration(row.id)));
  }),
);

const balanceReq = { body: z.object({ credits: z.number().min(0).max(1e12) }).strict() };
sttAdminRouter.put(
  '/stt/balance',
  requirePermission('integrations.manage'),
  validate(balanceReq),
  h(async (req, res) => {
    const { body } = validated(req, balanceReq);
    const row = await prisma.integration.findFirst({
      where: { kind: 'STT_AISHA', deletedAt: null },
    });
    if (!row) throw new AppError('STT_NOT_CONNECTED');
    await patchConfig(row.id, {
      balanceCredits: body.credits,
      balanceSetAt: new Date().toISOString(),
    });
    res.json(await sttBalance());
  }),
);

sttAdminRouter.get(
  '/stt/status',
  requirePermission('integrations.manage'),
  h(async (_req, res) => {
    res.json(await sttStatus());
  }),
);

export function registerStt(): void {
  if (integrationsMode() !== 'off') registerTranscriber(transcriber);
  registerIntegrationJob({ name: STT_JOB, attempts: 3, handler: runTranscript });
  registerIntegrationJob({
    name: STT_AUTO_JOB,
    everyMs: 30_000,
    attempts: 1,
    handler: () => autoTick(),
  });
  registerVerifier('STT_AISHA', async (row) => {
    const v = await new AishaSttProvider(row).verify();
    return v.ok ? { ok: true } : { ok: false, code: v.code ?? 'STT_KEY_INVALID' };
  });
  // Yozuv kelganda darhol (9.11.3).
  domainEvents.on(
    'call.recording_attached',
    async () => {
      await enqueueIntegrationJob(
        STT_AUTO_JOB,
        {},
        { jobId: `stt-auto-${Math.floor(Date.now() / 5000)}` },
      );
    },
    { id: '9.stt.recording_attached', mode: 'async' },
  );
  registerHealthCheck({
    key: 'stt.balance',
    group: 'billing',
    external: false,
    ignorable: true,
    async run() {
      const b = await sttBalance();
      if (b.credits === null) return { status: 'OFF', code: 'STT_BALANCE_UNKNOWN' };
      if (b.credits <= 0) return { status: 'CRIT', code: 'STT_BALANCE_EMPTY', params: b };
      const warn = await getSetting('stt.balanceWarnMinutes');
      if (b.minutes !== null && b.minutes < warn)
        return { status: 'WARN', code: 'STT_BALANCE_LOW', params: b };
      return { status: 'OK', code: 'STT_BALANCE_OK', params: b };
    },
  });
}
