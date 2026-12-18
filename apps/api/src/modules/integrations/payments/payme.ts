import type { ServiceActor } from '../../../lib/actor.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { env } from '../../../config/env.js';
import {
  getForPayment,
  markCancelled,
  markPaid,
  markPending,
  releasePending,
  type PaymentProviderAdapter,
} from '../../sales/invoices.service.js';
import { D } from '../../sales/money.js';
import {
  createIntegration,
  findActiveByKind,
  getIntegrationCached,
  loadSecrets,
  toView,
} from '../core/integrations.service.js';
import { verifyPaymeAuth } from '../core/signature.js';
import { recordPaymentRequest, withPayLock } from './lock.js';

/**
 * Payme Merchant API (9.17.2). Payme bizga JSON-RPC bilan murojaat qiladi (pull modeli):
 * `CheckPerformTransaction`, `CreateTransaction`, `PerformTransaction`, `CancelTransaction`,
 * `CheckTransaction`, `GetStatement`. Javob har doim HTTP 200. Pul faqat 4-modul
 * `invoices.*` servislari orqali o'zgaradi; ikki marta to'lov — mutex + noyob indekslar.
 */

export const PAYME_TIMEOUT_MS = 12 * 3600_000;
export const PAYME_MIN_UZS = 1000;
const STATE_CREATED = 1;
const STATE_PERFORMED = 2;
const STATE_CANCELLED = -1;
const STATE_CANCELLED_AFTER = -2;
const REASON_TIMEOUT = 4;

type PaymeConfig = { merchantId: string };

// --- Xatolar (Payme hujjatidagi kodlar) ---

const MESSAGES: Record<number, { ru: string; uz: string; en: string }> = {
  [-32504]: {
    ru: 'Недостаточно привилегий',
    uz: "Ruxsat yo'q",
    en: 'Insufficient privileges',
  },
  [-32700]: { ru: 'Ошибка парсинга', uz: "So'rovni o'qib bo'lmadi", en: 'Parse error' },
  [-32600]: { ru: 'Неверный запрос', uz: "Noto'g'ri so'rov", en: 'Invalid request' },
  [-32601]: { ru: 'Метод не найден', uz: 'Metod topilmadi', en: 'Method not found' },
  [-32400]: { ru: 'Системная ошибка', uz: 'Tizim xatosi', en: 'System error' },
  [-31001]: { ru: 'Неверная сумма', uz: "Summa noto'g'ri", en: 'Incorrect amount' },
  [-31003]: { ru: 'Транзакция не найдена', uz: 'Tranzaksiya topilmadi', en: 'Not found' },
  [-31008]: {
    ru: 'Невозможно выполнить операцию',
    uz: "Amalni bajarib bo'lmaydi",
    en: 'Unable to perform operation',
  },
  [-31050]: {
    ru: 'Счёт не найден или недоступен',
    uz: 'Hisob topilmadi yoki to‘lab bo‘lmaydi',
    en: 'Invoice not found or unavailable',
  },
};

export class PaymeError extends Error {
  constructor(
    readonly code: number,
    readonly data?: string,
  ) {
    super(`payme ${code}`);
    this.name = 'PaymeError';
  }
}

type RpcResponse =
  | { jsonrpc: '2.0'; id: unknown; result: unknown }
  | {
      jsonrpc: '2.0';
      id: unknown;
      error: { code: number; message: { ru: string; uz: string; en: string }; data?: string };
    };

function rpcError(id: unknown, e: PaymeError): RpcResponse {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: {
      code: e.code,
      message: MESSAGES[e.code] ?? MESSAGES[-32400]!,
      ...(e.data ? { data: e.data } : {}),
    },
  };
}

// --- Yordamchilar ---

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function num(p: Record<string, unknown>, k: string): number {
  const v = p[k];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new PaymeError(-32600, k);
  return v;
}

function str(p: Record<string, unknown>, k: string): string {
  const v = p[k];
  if (typeof v !== 'string' || !v || v.length > 100) throw new PaymeError(-32600, k);
  return v;
}

function invoiceIdOf(p: Record<string, unknown>): string {
  const acc = p.account;
  const id = isObj(acc) ? acc.invoice_id : undefined;
  if (typeof id !== 'string' || !UUID_RE.test(id)) throw new PaymeError(-31050, 'invoice_id');
  return id;
}

const tiyinOf = (amountUzs: string) => BigInt(D(amountUzs).times(100).toFixed(0));
const uzsOf = (tiyin: bigint) => D(tiyin.toString()).dividedBy(100).toFixed(2);
const n = (v: bigint | null | undefined) => (v === null || v === undefined ? 0 : Number(v));

/** Hisob Payme orqali to'lanadimi va summa mosmi (`CheckPerformTransaction` mantiqi). */
async function checkInvoice(invoiceId: string, amount: number) {
  let inv: Awaited<ReturnType<typeof getForPayment>>;
  try {
    inv = await getForPayment(invoiceId);
  } catch (err) {
    if (err instanceof AppError && err.code === 'INVOICE_NOT_FOUND') {
      throw new PaymeError(-31050, 'invoice_id');
    }
    throw err;
  }
  if (inv.provider !== 'PAYME') throw new PaymeError(-31050, 'invoice_id');
  if (inv.status === 'PAID' || inv.status === 'CANCELLED') {
    throw new PaymeError(-31050, 'invoice_id');
  }
  if (!Number.isInteger(amount) || BigInt(amount) !== tiyinOf(inv.amountUzs)) {
    throw new PaymeError(-31001, 'amount');
  }
  return inv;
}

type TxRow = NonNullable<Awaited<ReturnType<typeof prisma.paymeTransaction.findUnique>>>;

/** `state = 1` tranzaksiyani bekor qilish: avval hisob `NEW`ga, keyin qator (takrorga chidamli). */
async function cancelCreated(t: TxRow, reason: number): Promise<TxRow> {
  await releasePending(t.invoiceId, { providerTxId: t.paymeId });
  return prisma.paymeTransaction.update({
    where: { id: t.id },
    data: { state: STATE_CANCELLED, cancelTime: BigInt(Date.now()), reason },
  });
}

const expired = (t: TxRow, now = Date.now()) => now - Number(t.createTime) > PAYME_TIMEOUT_MS;

async function findTx(integrationId: string, paymeId: string): Promise<TxRow> {
  const t = await prisma.paymeTransaction.findUnique({ where: { paymeId } });
  if (!t || t.integrationId !== integrationId) throw new PaymeError(-31003, 'id');
  return t;
}

// --- Metodlar ---

async function checkPerform(p: Record<string, unknown>) {
  const invoiceId = invoiceIdOf(p);
  const inv = await checkInvoice(invoiceId, num(p, 'amount'));
  // Boshqa tranzaksiya bilan to'lov kutilmoqda.
  if (inv.status === 'PENDING') throw new PaymeError(-31050, 'invoice_id');
  return { allow: true };
}

async function createTransaction(integrationId: string, p: Record<string, unknown>) {
  const paymeId = str(p, 'id');
  const amount = num(p, 'amount');
  const paymeTime = num(p, 'time');
  if (!Number.isSafeInteger(paymeTime) || paymeTime < 0) throw new PaymeError(-32600, 'time');
  const invoiceId = invoiceIdOf(p);
  return withPayLock(invoiceId, async () => {
    const ex = await prisma.paymeTransaction.findUnique({ where: { paymeId } });
    if (ex) {
      if (ex.integrationId !== integrationId || ex.invoiceId !== invoiceId) {
        throw new PaymeError(-31008, 'id');
      }
      if (ex.state !== STATE_CREATED) throw new PaymeError(-31008, 'state');
      if (expired(ex)) {
        await cancelCreated(ex, REASON_TIMEOUT);
        throw new PaymeError(-31008, 'timeout');
      }
      return { create_time: n(ex.createTime), transaction: ex.id, state: ex.state };
    }
    // Payme hujjati: tranzaksiya Payme'da yaratilganiga 12 soatdan oshgan bo'lsa — qabul qilinmaydi.
    if (Date.now() - paymeTime >= PAYME_TIMEOUT_MS) throw new PaymeError(-31008, 'time');
    await checkInvoice(invoiceId, amount);
    const active = await prisma.paymeTransaction.findFirst({
      where: { invoiceId, state: STATE_CREATED },
      select: { id: true },
    });
    if (active) throw new PaymeError(-31050, 'invoice_id');
    try {
      await markPending(invoiceId, { providerTxId: paymeId });
    } catch (err) {
      if (err instanceof AppError) throw new PaymeError(-31050, 'invoice_id');
      throw err;
    }
    try {
      const t = await prisma.paymeTransaction.create({
        data: {
          integrationId,
          paymeId,
          invoiceId,
          amountTiyin: BigInt(amount),
          state: STATE_CREATED,
          createTime: BigInt(Date.now()),
          paymeTime: BigInt(paymeTime),
        },
      });
      return { create_time: n(t.createTime), transaction: t.id, state: t.state };
    } catch (err) {
      await releasePending(invoiceId, { providerTxId: paymeId });
      logger.warn({ err, invoiceId }, 'Payme tranzaksiyasi yozilmadi');
      throw new PaymeError(-31050, 'invoice_id');
    }
  });
}

async function performTransaction(integrationId: string, p: Record<string, unknown>) {
  const first = await findTx(integrationId, str(p, 'id'));
  return withPayLock(first.invoiceId, async () => {
    const t = await findTx(integrationId, first.paymeId);
    if (t.state === STATE_PERFORMED) {
      return { transaction: t.id, perform_time: n(t.performTime), state: t.state };
    }
    if (t.state !== STATE_CREATED) throw new PaymeError(-31008, 'state');
    if (expired(t)) {
      await cancelCreated(t, REASON_TIMEOUT);
      throw new PaymeError(-31008, 'timeout');
    }
    const now = Date.now();
    try {
      await markPaid(t.invoiceId, {
        providerTxId: t.paymeId,
        amountUzs: uzsOf(t.amountTiyin),
        paidAt: new Date(now),
      });
    } catch (err) {
      if (err instanceof AppError) {
        logger.warn({ code: err.code, invoiceId: t.invoiceId }, "Payme: to'lov o'tkazilmadi");
        throw new PaymeError(-31008, err.code);
      }
      throw err;
    }
    const done = await prisma.paymeTransaction.update({
      where: { id: t.id },
      data: { state: STATE_PERFORMED, performTime: BigInt(now) },
    });
    return { transaction: done.id, perform_time: n(done.performTime), state: done.state };
  });
}

async function cancelTransaction(integrationId: string, p: Record<string, unknown>) {
  const reason = num(p, 'reason');
  const first = await findTx(integrationId, str(p, 'id'));
  return withPayLock(first.invoiceId, async () => {
    let t = await findTx(integrationId, first.paymeId);
    if (t.state === STATE_CREATED) {
      t = await cancelCreated(t, reason);
    } else if (t.state === STATE_PERFORMED) {
      // Qaytarish: 4-modul `PAID` hisobni `REFUNDED` qiladi, to'lov bekor (`VOIDED`).
      await markCancelled(t.invoiceId, { providerTxId: t.paymeId, reason: 'PROVIDER_CANCELLED' });
      t = await prisma.paymeTransaction.update({
        where: { id: t.id },
        data: { state: STATE_CANCELLED_AFTER, cancelTime: BigInt(Date.now()), reason },
      });
    }
    return { transaction: t.id, cancel_time: n(t.cancelTime), state: t.state };
  });
}

async function checkTransaction(integrationId: string, p: Record<string, unknown>) {
  const t = await findTx(integrationId, str(p, 'id'));
  return {
    create_time: n(t.createTime),
    perform_time: n(t.performTime),
    cancel_time: n(t.cancelTime),
    transaction: t.id,
    state: t.state,
    reason: t.reason ?? null,
  };
}

/**
 * `GetStatement`: Payme hujjati bo'yicha oraliq Payme'dagi yaratilish vaqti (`time`) bo'yicha
 * olinadi va javobdagi `time` ham Payme vaqti (bizning `create_time` emas).
 */
async function getStatement(integrationId: string, p: Record<string, unknown>) {
  const from = num(p, 'from');
  const to = num(p, 'to');
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) throw new PaymeError(-32600);
  const rows = await prisma.paymeTransaction.findMany({
    where: { integrationId, paymeTime: { gte: BigInt(from), lte: BigInt(to) } },
    orderBy: { paymeTime: 'asc' },
  });
  return {
    transactions: rows.map((t) => ({
      id: t.paymeId,
      time: n(t.paymeTime),
      amount: n(t.amountTiyin),
      account: { invoice_id: t.invoiceId },
      create_time: n(t.createTime),
      perform_time: n(t.performTime),
      cancel_time: n(t.cancelTime),
      transaction: t.id,
      state: t.state,
      reason: t.reason ?? null,
    })),
  };
}

/** `POST /api/hooks/payme/:id` — JSON-RPC javobi (har doim HTTP 200). */
export async function handlePaymeRpc(input: {
  integrationId: string;
  authorization: string | undefined;
  body: unknown;
  invalidJson: boolean;
}): Promise<RpcResponse> {
  const id = isObj(input.body) ? input.body.id : null;
  let authed = false;
  let out: RpcResponse | undefined;
  try {
    const row = await getIntegrationCached(input.integrationId);
    if (!row || row.kind !== 'PAYME' || row.status === 'DISABLED') throw new PaymeError(-32504);
    const s = await loadSecrets(row);
    const keys = row.testMode ? [s.testKey || s.key || ''] : [s.key ?? ''];
    if (!verifyPaymeAuth(input.authorization, keys)) throw new PaymeError(-32504);
    authed = true;
    if (input.invalidJson) throw new PaymeError(-32700);
    const body = input.body;
    if (!isObj(body) || typeof body.method !== 'string' || !isObj(body.params)) {
      throw new PaymeError(-32600);
    }
    const params = body.params;
    let result: unknown;
    switch (body.method) {
      case 'CheckPerformTransaction':
        result = await checkPerform(params);
        break;
      case 'CreateTransaction':
        result = await createTransaction(row.id, params);
        break;
      case 'PerformTransaction':
        result = await performTransaction(row.id, params);
        break;
      case 'CancelTransaction':
        result = await cancelTransaction(row.id, params);
        break;
      case 'CheckTransaction':
        result = await checkTransaction(row.id, params);
        break;
      case 'GetStatement':
        result = await getStatement(row.id, params);
        break;
      default:
        throw new PaymeError(-32601, body.method.slice(0, 50));
    }
    out = { jsonrpc: '2.0', id, result };
  } catch (err) {
    if (err instanceof PaymeError) out = rpcError(id, err);
    else {
      logger.error({ err, integrationId: input.integrationId }, 'Payme so‘rovi xatosi');
      out = rpcError(id, new PaymeError(-32400));
    }
  }
  // 9.2.3: sinxron protokol ham xom so'rovni `WebhookInbox`ga yozadi (tekshiruv uchun);
  // avtorizatsiyadan o'tmagan so'rov saqlanmaydi.
  if (authed) {
    const b = isObj(input.body) ? input.body : {};
    const params = isObj(b.params) ? b.params : {};
    await recordPaymentRequest('payme', input.integrationId, {
      key: `${typeof b.method === 'string' ? b.method.slice(0, 50) : '?'}:${typeof params.id === 'string' ? params.id.slice(0, 100) : ''}`,
      request: input.body ?? null,
      response: 'error' in out ? { error: out.error.code } : { result: out.result },
    });
  }
  return out;
}

// --- Adapter (4-modul registri) ---

async function activePayme() {
  const row = await findActiveByKind('PAYME');
  return row && row.status === 'CONNECTED' ? row : null;
}

export const paymeAdapter: PaymentProviderAdapter = {
  code: 'PAYME',
  name: 'Payme',
  isConfigured: async () => !!(await activePayme()),
  createPaymentUrl: async (inv) => {
    const row = await activePayme();
    if (!row) throw new AppError('PAY_NOT_CONFIGURED');
    if (inv.amountUzs.lessThan(PAYME_MIN_UZS)) {
      throw new AppError('PAY_AMOUNT_TOO_SMALL', { details: { minUzs: String(PAYME_MIN_UZS) } });
    }
    const { merchantId } = row.config as PaymeConfig;
    const tiyin = inv.amountUzs.times(100).toFixed(0);
    const params = Buffer.from(`m=${merchantId};ac.invoice_id=${inv.id};a=${tiyin}`).toString(
      'base64',
    );
    const host = row.testMode ? 'checkout.test.paycom.uz' : 'checkout.paycom.uz';
    return `https://${host}/${params}`;
  },
};

// --- Ulash (admin) ---

export async function connectPayme(
  input: { merchantId: string; key: string; testKey?: string | undefined; testMode: boolean },
  actor: ServiceActor,
) {
  const row = await createIntegration(
    {
      kind: 'PAYME',
      name: 'Payme',
      externalId: input.merchantId,
      status: 'CONNECTED',
      config: { merchantId: input.merchantId },
      secrets: { key: input.key, ...(input.testKey ? { testKey: input.testKey } : {}) },
      testMode: input.testMode,
    },
    actor,
  );
  return {
    ...toView(row),
    webhookUrl: `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}/api/hooks/payme/${row.id}`,
  };
}

// --- Soatlik ish: 12 soatdan eski `state = 1` → bekor (sabab 4), hisob `NEW` ---

export async function expirePaymeTransactions(now = Date.now()): Promise<number> {
  const stale = await prisma.paymeTransaction.findMany({
    where: { state: STATE_CREATED, createTime: { lt: BigInt(now - PAYME_TIMEOUT_MS) } },
    select: { id: true, invoiceId: true },
    take: 500,
  });
  let count = 0;
  for (const s of stale) {
    try {
      await withPayLock(s.invoiceId, async () => {
        const t = await prisma.paymeTransaction.findUnique({ where: { id: s.id } });
        if (!t || t.state !== STATE_CREATED || !expired(t, now)) return;
        await cancelCreated(t, REASON_TIMEOUT);
        count++;
      });
    } catch (err) {
      logger.warn({ err, txId: s.id }, 'Payme: eskirgan tranzaksiya bekor qilinmadi');
    }
  }
  return count;
}
