import { createHash } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { ServiceActor } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { type Prisma } from '../../../generated/prisma/client.js';
import { logger } from '../../../lib/logger.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { actorOf } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { enqueueIntegrationJob } from '../../../jobs/integrations.js';
import { getSetting } from '../../settings/settings.service.js';
import { externalAllowed } from '../core/http.js';
import {
  config,
  createIntegration,
  findActiveByKind,
  getIntegration,
  invalidateIntegration,
  loadSecrets,
  toView,
  writeSecrets,
} from '../core/integrations.service.js';
import type { JobCtx } from '../core/registry.js';
import { appSecretOf } from './app.service.js';
import { graph } from './graph.js';

/**
 * Meta Conversions API (9.16; manbada kod yo'q — rejaga qo'shilgan, standart o'chiq).
 * `deal.won` → `Purchase` (va `meta.capi.sendLeads` bo'lsa `deal.created` → `Lead`); faqat manbasi
 * Meta (Lead Ads, Instagram, Messenger) bo'lgan va telefoni yoki `leadgenId`si bor mijozlar.
 * Telefon faqat SHA-256 bilan ketadi. `CapiEvent (dealId, eventName)` noyob — bir bitimga bir marta.
 */

export const CAPI_JOB = 'meta.capi.send';
export const CAPI_ATTEMPTS = 5;

interface CapiConfig {
  datasetId: string;
  testEventCode?: string | null;
  [k: string]: unknown;
}

type EventName = 'Purchase' | 'Lead';

export const sha256 = (v: string) => createHash('sha256').update(v, 'utf8').digest('hex');

/** E.164 raqam Meta talabi bo'yicha: faqat raqamlar (`+` siz), keyin SHA-256. */
export const hashPhone = (e164: string) => sha256(e164.replace(/\D/g, ''));

/** Mijoz manbasi Meta'mi (Lead Ads, Instagram, Messenger). */
async function isMetaSource(leadSourceId: string | null | undefined): Promise<boolean> {
  if (!leadSourceId) return false;
  const ls = await prisma.leadSource.findUnique({
    where: { id: leadSourceId },
    select: { type: true, channel: true },
  });
  if (!ls) return false;
  return ls.type === 'LEAD_ADS' || ls.channel === 'INSTAGRAM' || ls.channel === 'MESSENGER';
}

/** Hodisani yozish (bir marta) va navbatga qo'yish. */
export async function queueCapiEvent(
  dealId: string,
  clientId: string,
  eventName: EventName,
  leadSourceId?: string | null,
): Promise<{ queued: boolean; reason?: string }> {
  const cfg = await getSetting('meta.capi');
  if (!cfg.enabled) return { queued: false, reason: 'DISABLED' };
  if (eventName === 'Lead' && !cfg.sendLeads) return { queued: false, reason: 'LEADS_DISABLED' };
  if (!(await findActiveByKind('META_CAPI'))) return { queued: false, reason: 'NOT_CONNECTED' };
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: {
      leadSourceId: true,
      deletedAt: true,
      phones: { select: { e164: true } },
    },
  });
  if (!client || client.deletedAt) return { queued: false, reason: 'NO_CLIENT' };
  const meta = (await isMetaSource(leadSourceId)) || (await isMetaSource(client.leadSourceId));
  if (!meta) return { queued: false, reason: 'NOT_META_SOURCE' };
  const lead = await prisma.metaLead.findFirst({
    where: { clientId },
    orderBy: { createdTime: 'desc' },
    select: { leadgenId: true },
  });
  if (!client.phones.length && !lead) return { queued: false, reason: 'NO_MATCH_KEYS' };
  const r = await prisma.capiEvent.createMany({
    data: [{ dealId, eventName, status: 'QUEUED' }],
    skipDuplicates: true,
  });
  if (!r.count) return { queued: false, reason: 'DUPLICATE' };
  await enqueueIntegrationJob(
    CAPI_JOB,
    { dealId, eventName },
    { jobId: `capi-${dealId}-${eventName}` },
  );
  return { queued: true };
}

/** Meta'ga yuboriladigan hodisa (sinov va tekshiruv uchun alohida). */
export async function buildCapiEvent(dealId: string, eventName: EventName) {
  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    select: {
      id: true,
      clientId: true,
      amount: true,
      wonAmount: true,
      closedAt: true,
      createdAt: true,
      client: { select: { phones: { select: { e164: true } } } },
    },
  });
  if (!deal) return null;
  const lead = await prisma.metaLead.findFirst({
    where: { clientId: deal.clientId },
    orderBy: { createdTime: 'desc' },
    select: { leadgenId: true },
  });
  const at = eventName === 'Purchase' ? (deal.closedAt ?? new Date()) : deal.createdAt;
  const value = deal.wonAmount ?? deal.amount;
  return {
    event_name: eventName,
    event_time: Math.floor(at.getTime() / 1000),
    event_id: deal.id,
    action_source: 'system_generated',
    user_data: {
      ph: [...new Set(deal.client.phones.map((p) => hashPhone(p.e164)))],
      ...(lead ? { lead_id: lead.leadgenId } : {}),
    },
    custom_data: {
      currency: 'UZS',
      ...(value !== null ? { value: Number(value.toString()) } : {}),
    },
  };
}

/** Navbat ishi: `POST /{datasetId}/events`. Xato bo'lsa qayta urinish (5 marta), keyin `FAILED`. */
export async function sendCapiEvent(
  data: Record<string, unknown>,
  ctx: JobCtx,
): Promise<{ status: string }> {
  const dealId = String(data.dealId);
  const eventName = String(data.eventName) as EventName;
  const row = await prisma.capiEvent.findUnique({
    where: { dealId_eventName: { dealId, eventName } },
  });
  if (!row || row.status === 'SENT') return { status: row?.status ?? 'MISSING' };
  const mark = (patch: { status: string; error?: string | null; sentAt?: Date }) =>
    prisma.capiEvent.update({
      where: { dealId_eventName: { dealId, eventName } },
      data: { ...patch, attempts: { increment: 1 } },
    });
  // Sinov rejimida tashqariga chiqilmaydi: navbatda qoladi (live'da qayta qo'yilmaydi).
  if (!externalAllowed()) {
    await mark({ status: 'FAILED', error: 'SANDBOX' });
    return { status: 'FAILED' };
  }
  const integ = await findActiveByKind('META_CAPI');
  if (!integ) {
    await mark({ status: 'FAILED', error: 'NOT_CONNECTED' });
    return { status: 'FAILED' };
  }
  const cfg = config<CapiConfig>(integ);
  const token = (await loadSecrets(integ.id)).accessToken;
  const event = await buildCapiEvent(dealId, eventName);
  if (!token || !cfg.datasetId || !event) {
    await mark({ status: 'FAILED', error: !event ? 'NO_DEAL' : 'NOT_CONFIGURED' });
    return { status: 'FAILED' };
  }
  try {
    await graph(
      'POST',
      `${cfg.datasetId}/events`,
      {
        token,
        appSecret: integ.parentId ? await appSecretOf(integ.parentId) : null,
        integrationId: integ.id,
      },
      {
        body: {
          data: [event],
          ...(cfg.testEventCode ? { test_event_code: cfg.testEventCode } : {}),
        },
      },
    );
  } catch (err) {
    const msg = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    await mark({ status: ctx.final ? 'FAILED' : 'QUEUED', error: msg });
    if (ctx.final) return { status: 'FAILED' };
    throw err;
  }
  await mark({ status: 'SENT', error: null, sentAt: new Date() });
  return { status: 'SENT' };
}

/** Tinglovchilar (9.24.2): `deal.won`, `deal.created`. */
export function registerCapiListeners(): void {
  domainEvents.on(
    'deal.won',
    async (e) => {
      await queueCapiEvent(e.dealId, e.clientId, 'Purchase').catch((err: unknown) =>
        logger.warn({ err, dealId: e.dealId }, "CAPI Purchase navbatga qo'yilmadi"),
      );
    },
    { mode: 'async', id: '9.meta.capi.won' },
  );
  domainEvents.on(
    'deal.created',
    async (e) => {
      await queueCapiEvent(e.dealId, e.clientId, 'Lead', e.leadSourceId).catch((err: unknown) =>
        logger.warn({ err, dealId: e.dealId }, "CAPI Lead navbatga qo'yilmadi"),
      );
    },
    { mode: 'async', id: '9.meta.capi.lead' },
  );
}

// --- Ulash: `POST /api/v1/integrations/meta/capi` ---

const connectReq = {
  body: z
    .object({
      datasetId: z
        .string()
        .trim()
        .regex(/^\d{5,30}$/),
      accessToken: z.string().trim().max(2000).optional(),
      testEventCode: z.string().trim().max(100).nullish(),
    })
    .strict(),
};

export async function connectCapi(body: z.output<typeof connectReq.body>, actor: ServiceActor) {
  const app = await findActiveByKind('META_APP');
  const existing = await findActiveByKind('META_CAPI');
  const cfg: CapiConfig = { datasetId: body.datasetId, testEventCode: body.testEventCode ?? null };
  if (!existing) {
    if (!body.accessToken) {
      throw new AppError('INTEGRATION_SECRET_MISSING', { details: { name: 'accessToken' } });
    }
    const row = await createIntegration(
      {
        kind: 'META_CAPI',
        name: `Conversions API ${body.datasetId}`,
        externalId: body.datasetId,
        parentId: app?.id ?? null,
        status: 'CONNECTED',
        config: cfg,
        secrets: { accessToken: body.accessToken },
      },
      actor,
    );
    return toView(row);
  }
  await transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Integration" WHERE id = ${existing.id}::uuid FOR UPDATE`;
    const row = await getIntegration(existing.id, tx);
    await tx.integration.update({
      where: { id: row.id },
      data: {
        config: { ...config(row), ...cfg } as Prisma.InputJsonValue,
        externalId: body.datasetId,
        version: { increment: 1 },
      },
    });
    if (body.accessToken) await writeSecrets(tx, row, { accessToken: body.accessToken }, actor);
  });
  await invalidateIntegration(existing.id);
  return toView(await getIntegration(existing.id));
}

export const capiAdminRouter = Router();
const h = (fn: RequestHandler): RequestHandler => fn;
capiAdminRouter.post(
  '/meta/capi',
  requirePermission('integrations.manage'),
  validate(connectReq),
  h(async (req, res) => {
    const { body } = validated(req, connectReq);
    res.json(await connectCapi(body, actorOf(req)));
  }),
);
