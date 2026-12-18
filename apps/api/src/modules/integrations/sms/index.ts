import { randomBytes, randomUUID } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { integrationsMode } from '../../../config/env.js';
import type { ServiceActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { registerHealthCheck } from '../../../lib/registries.js';
import { registerSmsService, sms } from '../../../lib/sms.js';
import { localDate, zonedTimeToUtc } from '../../../lib/time.js';
import { actorOf } from '../../../middleware/auth.js';
import { requirePermission } from '../../../middleware/requirePermission.js';
import { validate, validated } from '../../../middleware/validate.js';
import { processInboundEvent } from '../../conversations/inbound.js';
import { registerChannelAdapter } from '../../conversations/channels.js';
import { getCompanyTimezone, getSetting } from '../../settings/settings.service.js';
import { externalAllowed, HttpError } from '../core/http.js';
import {
  createIntegration,
  findActiveByKind,
  getIntegrationCached,
  loadSecrets,
  toView,
} from '../core/integrations.service.js';
import { registerInboxHandler, registerVerifier, type InboxItem } from '../core/registry.js';
import { safeCompare } from '../core/signature.js';
import { intake } from '../core/webhook.js';
import { refreshQuietHours, smsAdapter } from './adapter.js';
import {
  activeEskiz,
  baseOf,
  ESKIZ_BASE,
  eskizBalance,
  eskizLogin,
  eskizTemplates,
} from './eskiz.js';
import { eskizSmsService } from './service.js';

/** 9-modul SMS (Eskiz, 9.9). */

const h = (fn: RequestHandler): RequestHandler => fn;

// =====================================================================
// Holat qaytarish webhook'i: `POST /api/hooks/eskiz/:id/:secret`
// =====================================================================

export const smsHooksRouter = Router();

const pick = (b: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) {
    const v = b[k];
    if (typeof v === 'string' && v) return v;
    if (typeof v === 'number') return String(v);
  }
  return null;
};

smsHooksRouter.post(
  '/:id/:secret',
  h(async (req, res) => {
    const row = await getIntegrationCached(String(req.params.id));
    const secret = row && row.kind === 'SMS_ESKIZ' ? (await loadSecrets(row)).callbackSecret : null;
    if (!row || !secret || !safeCompare(String(req.params.secret), secret)) {
      res.status(404).end();
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id = pick(body, 'message_id', 'id', 'request_id');
    const status = pick(body, 'status');
    if (id && status) {
      await intake('eskiz', row.id, [
        { dedupeKey: `${id}:${status.toUpperCase()}`, payload: body },
      ]);
    }
    res.status(200).json({ ok: true });
  }),
);

const STATUS_MAP: Record<string, 'DELIVERED' | 'FAILED'> = {
  DELIVRD: 'DELIVERED',
  DELIVERED: 'DELIVERED',
  REJECTD: 'FAILED',
  REJECTED: 'FAILED',
  UNDELIV: 'FAILED',
  UNDELIVERABLE: 'FAILED',
  EXPIRED: 'FAILED',
  FAILED: 'FAILED',
};

/** Navbatdagi holat: `SmsDispatch` va 2-modul `processInboundEvent` (`kind: 'status'`). */
export async function handleEskizStatus(item: InboxItem): Promise<void | 'SKIPPED'> {
  const body = (item.payload ?? {}) as Record<string, unknown>;
  const raw = pick(body, 'status')?.toUpperCase() ?? '';
  const status = STATUS_MAP[raw];
  if (!status) return 'SKIPPED';
  const ids = ['message_id', 'id', 'request_id']
    .map((k) => pick(body, k))
    .filter((x): x is string => !!x);
  if (!ids.length) return 'SKIPPED';
  const d = await prisma.smsDispatch.findFirst({ where: { eskizId: { in: ids } } });
  const eskizId = d?.eskizId ?? ids[0]!;
  const at = (() => {
    const s = pick(body, 'status_date', 'updated_at');
    const t = s ? new Date(s) : new Date();
    return Number.isNaN(t.getTime()) ? new Date() : t;
  })();
  if (d && d.status !== 'DELIVERED') {
    await prisma.smsDispatch.update({
      where: { id: d.id },
      data: { status, ...(status === 'FAILED' ? { errorCode: raw } : {}) },
    });
  }
  const account = item.integrationId
    ? await prisma.channelAccount.findFirst({
        where: { channel: 'SMS', integrationId: item.integrationId, deletedAt: null },
        select: { id: true },
      })
    : null;
  if (!account) return d ? undefined : 'SKIPPED';
  await processInboundEvent(account.id, {
    kind: 'status',
    externalId: eskizId,
    status,
    at,
    ...(status === 'FAILED' ? { reason: 'PROVIDER_ERROR', detail: raw } : {}),
  });
}

// =====================================================================
// Admin: `/api/v1/integrations/sms*` (`integrations.manage`)
// =====================================================================

export const smsAdminRouter = Router();
const manage = requirePermission('integrations.manage');

const connectReq = {
  body: z
    .object({
      email: z.string().trim().min(3).max(200),
      password: z.string().min(1).max(200),
      from: z.string().trim().min(1).max(20),
      baseUrl: z.url().max(300).optional(),
    })
    .strict(),
};

export async function connectSms(input: z.output<typeof connectReq.body>, actor: ServiceActor) {
  if (await findActiveByKind('SMS_ESKIZ')) throw new AppError('INTEGRATION_EXISTS');
  const base = (input.baseUrl || ESKIZ_BASE).replace(/\/$/, '');
  // Sinov rejimida tarmoqqa chiqilmaydi: login keyin (birinchi haqiqiy yuborishda) olinadi.
  let token: string | null = null;
  if (externalAllowed()) {
    try {
      token = await eskizLogin(base, input.email, input.password);
    } catch (err) {
      if (err instanceof HttpError) {
        throw new AppError('INTEGRATION_VERIFY_FAILED', { details: { reason: err.kind } });
      }
      throw err;
    }
  }
  const callbackSecret = randomBytes(24).toString('base64url');
  const row = await transaction(async (tx) => {
    const created = await createIntegration(
      {
        kind: 'SMS_ESKIZ',
        name: `SMS (${input.from})`,
        externalId: input.email.toLowerCase(),
        status: 'CONNECTED',
        config: {
          from: input.from,
          email: input.email,
          ...(input.baseUrl ? { baseUrl: base } : {}),
          ...(token
            ? { tokenExpiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString() }
            : {}),
        },
        secrets: {
          email: input.email,
          password: input.password,
          callbackSecret,
          ...(token ? { token } : {}),
        },
      },
      actor,
      { tx },
    );
    const hasDefault = await tx.channelAccount.findFirst({
      where: { channel: 'SMS', isDefault: true, deletedAt: null, isActive: true },
      select: { id: true },
    });
    // Segmentsiz (`leadSourceId = null`): faqat chiqish, ikkala segmentga xizmat qiladi.
    await tx.channelAccount.create({
      data: {
        channel: 'SMS',
        name: `SMS (${input.from})`,
        externalAccountId: `eskiz:${created.id}`,
        leadSourceId: null,
        isDefault: !hasDefault,
        isActive: true,
        integrationId: created.id,
        config: { integrationId: created.id },
      },
    });
    return created;
  });
  return toView(row);
}

smsAdminRouter.post(
  '/sms',
  manage,
  validate(connectReq),
  h(async (req, res) => {
    const { body } = validated(req, connectReq);
    res.status(201).json(await connectSms(body, actorOf(req)));
  }),
);

function monthStart(tz: string): Date {
  const today = localDate(new Date(), tz);
  return zonedTimeToUtc(`${today.slice(0, 7)}-01`, '00:00', tz);
}

export async function smsStatus() {
  const row = await activeEskiz();
  const any = row ?? (await findActiveByKind('SMS_ESKIZ'));
  const tz = await getCompanyTimezone();
  const sentThisMonth = await prisma.smsDispatch.count({
    where: {
      status: { in: ['QUEUED', 'SENT', 'DELIVERED'] },
      createdAt: { gte: monthStart(tz) },
    },
  });
  const external = !!row && externalAllowed();
  return {
    connected: !!row,
    integrationId: any?.id ?? null,
    status: any?.status ?? null,
    from: any ? ((any.config as { from?: string }).from ?? null) : null,
    balanceUzs: external ? await eskizBalance(row) : null,
    sentThisMonth,
    lastError: any?.lastErrorCode
      ? { code: any.lastErrorCode, text: any.lastErrorText, at: any.lastErrorAt }
      : null,
    templates: external ? await eskizTemplates(row) : [],
  };
}

smsAdminRouter.get(
  '/sms/status',
  manage,
  h(async (_req, res) => {
    res.json(await smsStatus());
  }),
);

const statsReq = {
  query: z.object({ date: z.iso.date().optional() }).strict(),
};

export async function smsStats(date?: string) {
  const tz = await getCompanyTimezone();
  const day = date ?? localDate(new Date(), tz);
  const from = zonedTimeToUtc(day, '00:00', tz);
  const to = new Date(from.getTime() + 86_400_000);
  const rows = await prisma.smsDispatch.groupBy({
    by: ['kind', 'status', 'skipReason'],
    where: { createdAt: { gte: from, lt: to } },
    _count: { _all: true },
    _sum: { parts: true },
  });
  const byKind: Record<string, { sent: number; parts: number; failed: number; skipped: number }> =
    {};
  const skipped: Record<string, number> = {};
  let sent = 0;
  let parts = 0;
  for (const r of rows) {
    const k = (byKind[r.kind] ??= { sent: 0, parts: 0, failed: 0, skipped: 0 });
    const n = r._count._all;
    if (r.status === 'SKIPPED') {
      k.skipped += n;
      const reason = r.skipReason ?? 'UNKNOWN';
      skipped[reason] = (skipped[reason] ?? 0) + n;
    } else if (r.status === 'FAILED') {
      k.failed += n;
    } else {
      k.sent += n;
      k.parts += r._sum.parts ?? 0;
      sent += n;
      parts += r._sum.parts ?? 0;
    }
  }
  return { date: day, sent, parts, skipped, byKind };
}

smsAdminRouter.get(
  '/sms/stats',
  manage,
  validate(statsReq),
  h(async (req, res) => {
    const { query } = validated(req, statsReq);
    res.json(await smsStats(query.date));
  }),
);

const testReq = {
  body: z
    .object({ phone: z.string().trim().min(5).max(30), text: z.string().trim().min(1).max(2000) })
    .strict(),
};

smsAdminRouter.post(
  '/sms/test',
  manage,
  validate(testReq),
  h(async (req, res) => {
    const { body } = validated(req, testReq);
    const r = await sms.sendAutomated('TEST', {
      refId: randomUUID(),
      phone: body.phone,
      text: body.text,
    });
    if (r.status === 'SKIPPED' && r.reason === 'NOT_CONNECTED') {
      throw new AppError('INTEGRATION_NOT_CONNECTED');
    }
    if (r.status === 'SKIPPED' && r.reason === 'INVALID_PHONE') {
      throw new AppError('SMS_PHONE_UNSUPPORTED');
    }
    res.json(r);
  }),
);

// =====================================================================
// Ro'yxatdan o'tkazish
// =====================================================================

export async function smsBalanceCheck(): Promise<{
  status: 'OK' | 'WARN' | 'CRIT' | 'OFF';
  code: string;
  params?: Record<string, unknown>;
}> {
  const row = await activeEskiz();
  if (!row) return { status: 'OFF', code: 'NOT_CONNECTED' };
  if (!externalAllowed()) return { status: 'OFF', code: 'SANDBOX' };
  const balance = await eskizBalance(row);
  const warnAt = await getSetting('sms.balanceWarnUzs');
  if (balance === null) return { status: 'WARN', code: 'SMS_BALANCE_UNAVAILABLE' };
  if (balance <= 0) return { status: 'CRIT', code: 'SMS_BALANCE_EMPTY', params: { balance } };
  if (balance < warnAt) {
    return { status: 'WARN', code: 'SMS_BALANCE_LOW', params: { balance, warnAt } };
  }
  return { status: 'OK', code: 'OK', params: { balance } };
}

export function registerSms(): void {
  registerInboxHandler('eskiz', handleEskizStatus);
  registerVerifier('SMS_ESKIZ', async (row) => {
    const balance = await eskizBalance(row);
    return balance === null
      ? { ok: false, code: 'SMS_BALANCE_UNAVAILABLE' }
      : { ok: true, details: { balanceUzs: balance, base: baseOf(row) } };
  });
  registerHealthCheck({
    key: 'sms.balance',
    group: 'billing',
    external: true,
    ignorable: false,
    run: smsBalanceCheck,
  });
  // 9.2.7: `off` — adapter va xizmat ro'yxatdan o'tmaydi (lib/sms standart: NOT_CONNECTED).
  if (integrationsMode() === 'off') return;
  registerChannelAdapter(smsAdapter);
  registerSmsService(eskizSmsService);
  void refreshQuietHours().catch((err: unknown) =>
    logger.debug({ err }, 'SMS tungi oyna sozlamasi hali o‘qilmadi'),
  );
}
