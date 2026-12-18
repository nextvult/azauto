import { createHash } from 'node:crypto';
import { env } from '../../../config/env.js';
import { metaOfAny, type ServiceActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { writeAudit } from '../../audit/audit.service.js';
import {
  getForPayment,
  markCancelled,
  markPaid,
  markPending,
  releasePending,
  type PaymentProviderAdapter,
} from '../../sales/invoices.service.js';
import { D } from '../../sales/money.js';
import { externalAllowed, httpRequest, HttpError } from '../core/http.js';
import {
  createIntegration,
  findActiveByKind,
  getIntegrationCached,
  loadSecrets,
  toView,
  type IntegrationRow,
} from '../core/integrations.service.js';
import { recordSandbox } from '../core/sandbox.js';
import { clickSign, safeCompare } from '../core/signature.js';
import { recordPaymentRequest, withPayLock } from './lock.js';

/**
 * Click SHOP API (9.17.3): `prepare` (action 0) va `complete` (action 1), forma ko'rinishida,
 * imzo `sign_string` (md5). Qaytarish — Click Merchant API (`Auth` sarlavhasi, sha1).
 */

export type ClickConfig = {
  serviceId: string;
  merchantId: string;
  merchantUserId: string;
  returnUrl?: string | null;
};

const MERCHANT_API = 'https://api.click.uz/v2/merchant';

const NOTES: Record<number, string> = {
  0: 'Success',
  [-1]: 'SIGN CHECK FAILED!',
  [-2]: 'Incorrect parameter amount',
  [-3]: 'Action not found',
  [-4]: 'Already paid',
  [-5]: 'User does not exist',
  [-6]: 'Transaction does not exist',
  [-7]: 'Failed to update user',
  [-8]: 'Error in request from click',
  [-9]: 'Transaction cancelled',
};

class ClickError extends Error {
  constructor(readonly code: number) {
    super(`click ${code}`);
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Fields = Record<string, string>;

function fieldsOf(body: unknown): Fields {
  const out: Fields = {};
  if (typeof body !== 'object' || body === null) return out;
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v;
    else if (typeof v === 'number') out[k] = String(v);
  }
  return out;
}

const REQUIRED = [
  'click_trans_id',
  'service_id',
  'merchant_trans_id',
  'amount',
  'action',
  'sign_time',
  'sign_string',
] as const;

export type ClickAction = 'prepare' | 'complete';

/** `POST /api/hooks/click/:id/prepare|complete` javobi (har doim HTTP 200). */
export async function handleClick(
  integrationId: string,
  action: ClickAction,
  body: unknown,
): Promise<Record<string, unknown>> {
  const signed = { ok: false };
  const out = await handleClickInner(integrationId, action, body, signed);
  // 9.2.3: imzosi to'g'ri so'rov va javob `WebhookInbox`ga (tekshiruv izi).
  if (signed.ok) {
    const f = fieldsOf(body);
    await recordPaymentRequest('click', integrationId, {
      key: `${action}:${(f.click_trans_id ?? '').slice(0, 50)}`,
      request: f,
      response: out,
    });
  }
  return out;
}

async function handleClickInner(
  integrationId: string,
  action: ClickAction,
  body: unknown,
  signed: { ok: boolean },
): Promise<Record<string, unknown>> {
  const f = fieldsOf(body);
  const base = {
    click_trans_id: f.click_trans_id ?? null,
    merchant_trans_id: f.merchant_trans_id ?? null,
  };
  const fail = (code: number) => ({ ...base, error: code, error_note: NOTES[code] ?? 'Error' });
  try {
    for (const k of REQUIRED) if (!f[k]) throw new ClickError(-8);
    if (action === 'complete' && !f.merchant_prepare_id) throw new ClickError(-8);
    const row = await getIntegrationCached(integrationId);
    if (!row || row.kind !== 'CLICK' || row.status === 'DISABLED') throw new ClickError(-1);
    const cfg = row.config as ClickConfig;
    const secretKey = (await loadSecrets(row)).secretKey;
    if (!secretKey || f.service_id !== String(cfg.serviceId)) throw new ClickError(-1);
    const expected = clickSign({
      clickTransId: f.click_trans_id!,
      serviceId: f.service_id,
      secretKey,
      merchantTransId: f.merchant_trans_id!,
      ...(action === 'complete' ? { merchantPrepareId: f.merchant_prepare_id! } : {}),
      amount: f.amount!,
      action: f.action!,
      signTime: f.sign_time!,
    });
    if (!safeCompare(f.sign_string, expected)) throw new ClickError(-1);
    signed.ok = true;
    if (f.action !== (action === 'prepare' ? '0' : '1')) throw new ClickError(-3);
    const amount = D(f.amount);
    if (!amount.isFinite() || amount.lessThanOrEqualTo(0)) throw new ClickError(-2);
    const invoiceId = f.merchant_trans_id!;
    if (!UUID_RE.test(invoiceId)) throw new ClickError(-5);
    if (action === 'prepare') {
      const prepareId = await prepare(row, f.click_trans_id!, invoiceId, f.amount!);
      return { ...base, merchant_prepare_id: prepareId, error: 0, error_note: NOTES[0] };
    }
    const confirmId = await complete(row, f, invoiceId);
    return { ...base, merchant_confirm_id: confirmId, error: 0, error_note: NOTES[0] };
  } catch (err) {
    if (err instanceof ClickError) return fail(err.code);
    logger.error({ err, integrationId, action }, 'Click so‘rovi xatosi');
    return fail(-7);
  }
}

async function invoiceFor(invoiceId: string) {
  try {
    const inv = await getForPayment(invoiceId);
    if (inv.provider !== 'CLICK') throw new ClickError(-5);
    return inv;
  } catch (err) {
    if (err instanceof AppError && err.code === 'INVOICE_NOT_FOUND') throw new ClickError(-5);
    throw err;
  }
}

async function prepare(
  row: IntegrationRow,
  clickTransId: string,
  invoiceId: string,
  amountRaw: string,
): Promise<number> {
  return withPayLock(invoiceId, async () => {
    const ex = await prisma.clickTransaction.findUnique({ where: { clickTransId } });
    if (ex) {
      if (ex.invoiceId !== invoiceId) throw new ClickError(-6);
      if (ex.status === 'COMPLETED') throw new ClickError(-4);
      if (ex.status === 'CANCELLED') throw new ClickError(-9);
      return ex.prepareId;
    }
    const inv = await invoiceFor(invoiceId);
    if (inv.status === 'PAID') throw new ClickError(-4);
    if (inv.status === 'CANCELLED') throw new ClickError(-9);
    if (!D(amountRaw).equals(D(inv.amountUzs))) throw new ClickError(-2);
    await pending(invoiceId, clickTransId);
    try {
      const t = await prisma.clickTransaction.create({
        data: {
          integrationId: row.id,
          clickTransId,
          invoiceId,
          amount: D(inv.amountUzs),
          status: 'PREPARED',
          preparedAt: new Date(),
        },
      });
      return t.prepareId;
    } catch (err) {
      await releasePending(invoiceId, { providerTxId: clickTransId });
      throw err;
    }
  });
}

/**
 * Hisobni `PENDING` qilish. Oldingi tayyorlangan (yakunlanmagan) Click urinishi bo'lsa — u
 * bekor qilinadi: mijoz to'lovni qaytadan boshlagan. Eski urinishning `complete`i `-9` oladi va
 * Click pulni qaytaradi.
 */
async function pending(invoiceId: string, clickTransId: string) {
  try {
    await markPending(invoiceId, { providerTxId: clickTransId });
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    if (err.code !== 'INVOICE_PENDING_EXISTS') throw new ClickError(-9);
    const old = await prisma.clickTransaction.findFirst({
      where: { invoiceId, status: 'PREPARED' },
    });
    if (!old) throw new ClickError(-9);
    await releasePending(invoiceId, { providerTxId: old.clickTransId });
    await prisma.clickTransaction.update({
      where: { id: old.id },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
    try {
      await markPending(invoiceId, { providerTxId: clickTransId });
    } catch (e) {
      if (e instanceof AppError) throw new ClickError(-9);
      throw e;
    }
  }
}

async function complete(row: IntegrationRow, f: Fields, invoiceId: string): Promise<number> {
  const prepareId = Number(f.merchant_prepare_id);
  if (!Number.isSafeInteger(prepareId)) throw new ClickError(-6);
  return withPayLock(invoiceId, async () => {
    const t = await prisma.clickTransaction.findUnique({ where: { prepareId } });
    if (
      !t ||
      t.integrationId !== row.id ||
      t.clickTransId !== f.click_trans_id ||
      t.invoiceId !== invoiceId
    ) {
      throw new ClickError(-6);
    }
    if (t.status === 'COMPLETED') throw new ClickError(-4);
    if (t.status === 'CANCELLED') throw new ClickError(-9);
    if (Number(f.error ?? '0') < 0) {
      await releasePending(invoiceId, { providerTxId: t.clickTransId });
      await prisma.clickTransaction.update({
        where: { id: t.id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      throw new ClickError(-9);
    }
    if (!D(f.amount).equals(t.amount)) throw new ClickError(-2);
    try {
      await markPaid(invoiceId, { providerTxId: t.clickTransId, amountUzs: t.amount.toFixed(2) });
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      logger.warn({ code: err.code, invoiceId }, "Click: to'lov o'tkazilmadi");
      if (err.code === 'INVOICE_ALREADY_PAID' || err.code === 'INVOICE_CANCELLED') {
        // Hisob boshqa yo'l bilan to'langan yoki bekor: Click pulni qaytaradi, urinish yopiladi.
        await prisma.clickTransaction.update({
          where: { id: t.id },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        });
        throw new ClickError(err.code === 'INVOICE_ALREADY_PAID' ? -4 : -9);
      }
      if (err.code === 'INVOICE_AMOUNT_MISMATCH') throw new ClickError(-2);
      throw new ClickError(-7);
    }
    await prisma.clickTransaction.update({
      where: { id: t.id },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });
    return t.prepareId;
  });
}

// --- Adapter ---

async function activeClick() {
  const row = await findActiveByKind('CLICK');
  return row && row.status === 'CONNECTED' ? row : null;
}

export const clickAdapter: PaymentProviderAdapter = {
  code: 'CLICK',
  name: 'Click',
  isConfigured: async () => !!(await activeClick()),
  createPaymentUrl: async (inv) => {
    const row = await activeClick();
    if (!row) throw new AppError('PAY_NOT_CONFIGURED');
    const cfg = row.config as ClickConfig;
    const q = new URLSearchParams({
      service_id: String(cfg.serviceId),
      merchant_id: String(cfg.merchantId),
      amount: inv.amountUzs.toFixed(2),
      transaction_param: inv.id,
      return_url: cfg.returnUrl || env.PUBLIC_BASE_URL,
    });
    return `https://my.click.uz/services/pay?${q.toString()}`;
  },
};

// --- Ulash va qaytarish (admin) ---

export async function connectClick(
  input: {
    serviceId: string;
    merchantId: string;
    merchantUserId: string;
    secretKey: string;
    returnUrl?: string | undefined;
  },
  actor: ServiceActor,
) {
  const row = await createIntegration(
    {
      kind: 'CLICK',
      name: 'Click',
      externalId: input.serviceId,
      status: 'CONNECTED',
      config: {
        serviceId: input.serviceId,
        merchantId: input.merchantId,
        merchantUserId: input.merchantUserId,
        returnUrl: input.returnUrl ?? null,
      },
      secrets: { secretKey: input.secretKey },
    },
    actor,
  );
  const base = `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}/api/hooks/click/${row.id}`;
  return { ...toView(row), prepareUrl: `${base}/prepare`, completeUrl: `${base}/complete` };
}

/** Click Merchant API `Auth`: `merchantUserId:sha1(timestamp + secretKey):timestamp`. */
export function clickAuthHeader(merchantUserId: string, secretKey: string, ts: number): string {
  const digest = createHash('sha1').update(`${ts}${secretKey}`, 'utf8').digest('hex');
  return `${merchantUserId}:${digest}:${ts}`;
}

export async function reverseClickPayment(clickTransId: string, actor: ServiceActor) {
  const found = await prisma.clickTransaction.findUnique({ where: { clickTransId } });
  if (!found) throw new AppError('PAY_TX_NOT_FOUND');
  // Bir vaqtda ikki admin bossa Click'ga ikki so'rov ketmasin: holat qulf ostida qayta o'qiladi.
  const busyKey = `click:reversal:${found.id}`;
  if (!(await redis.set(busyKey, '1', 'EX', 120, 'NX'))) {
    throw new AppError('PAY_REVERSAL_FAILED', { details: { reason: 'IN_PROGRESS' } });
  }
  try {
    const t = await prisma.clickTransaction.findUniqueOrThrow({ where: { id: found.id } });
    if (t.status !== 'COMPLETED') {
      throw new AppError('PAY_REVERSAL_FAILED', { details: { reason: 'NOT_COMPLETED' } });
    }
    return await reverseLocked(t, clickTransId, actor);
  } finally {
    await redis.del(busyKey);
  }
}

async function reverseLocked(
  t: NonNullable<Awaited<ReturnType<typeof prisma.clickTransaction.findUnique>>>,
  clickTransId: string,
  actor: ServiceActor,
) {
  const row = await prisma.integration.findUnique({ where: { id: t.integrationId } });
  if (!row || row.deletedAt) throw new AppError('INTEGRATION_NOT_FOUND');
  const cfg = row.config as ClickConfig;
  if (externalAllowed()) {
    const secretKey = (await loadSecrets(row)).secretKey;
    if (!secretKey) throw new AppError('INTEGRATION_SECRET_MISSING');
    const ts = Math.floor(Date.now() / 1000);
    let errorCode: number;
    try {
      const res = await httpRequest(
        {
          method: 'DELETE',
          url: `${MERCHANT_API}/payment/reversal/${encodeURIComponent(String(cfg.serviceId))}/${encodeURIComponent(clickTransId)}`,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Auth: clickAuthHeader(String(cfg.merchantUserId), secretKey, ts),
          },
        },
        { provider: 'click' },
      );
      const body = (() => {
        try {
          return res.json<{ error_code?: number }>();
        } catch {
          return null;
        }
      })();
      errorCode = res.status === 200 && body ? Number(body.error_code ?? -1) : res.status;
    } catch (err) {
      if (err instanceof HttpError) {
        throw new AppError('PAY_REVERSAL_FAILED', { details: { reason: err.kind } });
      }
      throw err;
    }
    if (errorCode !== 0) {
      throw new AppError('PAY_REVERSAL_FAILED', { details: { errorCode } });
    }
  } else {
    // Sinov rejimi: tashqariga chiqmaydi, faqat `SandboxOutbox`.
    await recordSandbox({
      channel: 'CLICK',
      integrationId: row.id,
      payload: { action: 'reversal', clickTransId },
    });
  }
  await withPayLock(t.invoiceId, async () => {
    await markCancelled(t.invoiceId, { providerTxId: clickTransId, reason: 'PROVIDER_CANCELLED' });
    await prisma.clickTransaction.update({
      where: { id: t.id },
      data: { status: 'CANCELLED', cancelledAt: new Date() },
    });
  });
  await writeAudit(prisma, metaOfAny(actor), {
    action: 'payment.reversal',
    entityType: 'ClickTransaction',
    entityId: t.id,
    after: { clickTransId, invoiceId: t.invoiceId, amount: t.amount.toFixed(2) },
  });
  return { result: 'OK' as const };
}

// --- Oxirgi to'lovlar (Payme + Click) ---

export async function recentPayments(limit: number) {
  const [pm, cl] = await Promise.all([
    prisma.paymeTransaction.findMany({ orderBy: { createdAt: 'desc' }, take: limit }),
    prisma.clickTransaction.findMany({ orderBy: { preparedAt: 'desc' }, take: limit }),
  ]);
  const PAYME_STATE: Record<number, string> = {
    1: 'PENDING',
    2: 'PAID',
    [-1]: 'CANCELLED',
    [-2]: 'REFUNDED',
  };
  const items = [
    ...pm.map((t) => ({
      provider: 'PAYME' as const,
      id: t.id,
      externalId: t.paymeId,
      invoiceId: t.invoiceId,
      amountUzs: D(t.amountTiyin.toString()).dividedBy(100).toFixed(2),
      status: PAYME_STATE[t.state] ?? String(t.state),
      createdAt: t.createdAt,
      paidAt: t.performTime ? new Date(Number(t.performTime)) : null,
    })),
    ...cl.map((t) => ({
      provider: 'CLICK' as const,
      id: t.id,
      externalId: t.clickTransId,
      invoiceId: t.invoiceId,
      amountUzs: t.amount.toFixed(2),
      status: t.status === 'COMPLETED' ? 'PAID' : t.status === 'PREPARED' ? 'PENDING' : 'CANCELLED',
      createdAt: t.preparedAt,
      paidAt: t.completedAt,
    })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
  const invs = await prisma.invoice.findMany({
    where: { id: { in: [...new Set(items.map((i) => i.invoiceId))] } },
    select: { id: true, number: true, orderId: true },
  });
  const byId = new Map(invs.map((i) => [i.id, i]));
  return {
    items: items.map((i) => ({
      ...i,
      invoiceNumber: byId.get(i.invoiceId)?.number ?? null,
      orderId: byId.get(i.invoiceId)?.orderId ?? null,
    })),
  };
}
