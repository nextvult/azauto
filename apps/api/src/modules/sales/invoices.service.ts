import type { InvoiceCancelReason } from '@azauto/shared';
import { env } from '../../config/env.js';
import { SYSTEM_ACTOR, type Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import {
  afterCommit,
  isUniqueViolation,
  type Prisma,
  prisma,
  transaction,
  type Tx,
} from '../../lib/prisma.js';
import { addDays, zonedTimeToUtc } from '../../lib/time.js';
import { uuidv7 } from '../../lib/uuid.js';
import { recordClientEvent } from '../clients/clients.service.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { D, formatUzs, money, type Dec } from './money.js';
import { labelOf, lockOrder, orderPrefix } from './orders.core.js';
import { recalcOrderMoney, reducePlannedForExcess } from './orders.money.js';
import { orderRooms, publishSales } from './sales.events.js';

/** Online to'lov (4.10): hisoblar va provayder adapterlari registri. */

// --- Adapterlar (4.10.4) ---

export interface PaymentProviderAdapter {
  code: string;
  name: string;
  isConfigured(): Promise<boolean>;
  createPaymentUrl(invoice: {
    id: string;
    number: number;
    amountUzs: Dec;
    orderNumber: string;
  }): Promise<string>;
  cancel?(invoice: { id: string; providerTxId?: string }): Promise<void>;
}

const providers = new Map<string, PaymentProviderAdapter>();

export function registerPaymentProvider(adapter: PaymentProviderAdapter): void {
  providers.set(adapter.code, adapter);
}
export function unregisterPaymentProvider(code: string): void {
  providers.delete(code);
}

/** A.1.7: sinov adapteri — `production`dan boshqa muhitda sozlangan. Testda o'chirib qo'yish mumkin. */
export const testProviderState = { enabled: true, fail: false };
export const testPaymentProvider: PaymentProviderAdapter = {
  code: 'TEST',
  name: 'Test',
  isConfigured: () => Promise.resolve(env.NODE_ENV !== 'production' && testProviderState.enabled),
  createPaymentUrl: (inv) => {
    if (testProviderState.fail) return Promise.reject(new Error('TEST_PROVIDER_FAILED'));
    return Promise.resolve(`https://pay.test.local/${inv.id}?amount=${inv.amountUzs.toFixed(2)}`);
  },
};

export async function listProviders() {
  return Promise.all(
    [...providers.values()].map(async (p) => ({
      code: p.code,
      name: p.name,
      configured: await p.isConfigured(),
    })),
  );
}

// --- Yaratish (4.10.3) ---

export async function createInvoices(
  actor: Actor,
  orderId: string,
  body: { amountUzs?: string | undefined },
) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      number: true,
      segment: true,
      status: true,
      clientId: true,
      totalUzs: true,
      acceptedUzs: true,
    },
  });
  if (!o || o.segment !== actor.segment) throw new AppError('ORDER_NOT_FOUND');
  if (o.status === 'CANCELLED') throw new AppError('INVOICE_ORDER_CANCELLED');
  const unpaid = D(o.totalUzs).minus(o.acceptedUzs);
  const amount = body.amountUzs
    ? D(body.amountUzs)
    : unpaid.lessThanOrEqualTo(0)
      ? D(o.totalUzs)
      : unpaid;
  const min = D(await getSetting('payments.invoiceMinAmountUzs'));
  if (amount.lessThan(min))
    throw new AppError('INVOICE_AMOUNT_TOO_LOW', { details: { minUzs: money(min) } });
  const configured: PaymentProviderAdapter[] = [];
  for (const p of providers.values()) if (await p.isConfigured()) configured.push(p);
  if (!configured.length) throw new AppError('PAYMENT_PROVIDER_NOT_CONFIGURED');
  const prefix = await orderPrefix();
  const groupId = uuidv7();
  // ID va raqam oldindan olinadi: adapter havolani tranzaksiyadan tashqarida yasaydi.
  const prepared: Array<{ id: string; number: number; provider: string; paymentUrl: string }> = [];
  const errors: Array<{ provider: string; code: string }> = [];
  for (const p of configured) {
    const id = uuidv7();
    const [{ n }] = await prisma.$queryRaw<[{ n: number }]>`
      SELECT nextval(pg_get_serial_sequence('"Invoice"', 'number'))::int AS n`;
    try {
      const paymentUrl = await p.createPaymentUrl({
        id,
        number: n,
        amountUzs: amount,
        orderNumber: labelOf(prefix, o.number),
      });
      prepared.push({ id, number: n, provider: p.code, paymentUrl });
    } catch (err) {
      logger.warn({ err, provider: p.code, orderId }, "to'lov havolasi yaratilmadi");
      errors.push({ provider: p.code, code: 'PROVIDER_ERROR' });
    }
  }
  if (prepared.length) {
    await transaction(async (tx) => {
      const order = await lockOrder(tx, orderId, actor);
      if (order.status === 'CANCELLED') throw new AppError('INVOICE_ORDER_CANCELLED');
      await tx.invoice.createMany({
        data: prepared.map((p) => ({
          id: p.id,
          number: p.number,
          groupId,
          orderId,
          clientId: order.clientId,
          provider: p.provider,
          amountUzs: amount,
          paymentUrl: p.paymentUrl,
          createdById: actor.userId,
        })),
      });
      for (const p of prepared) {
        await recordClientEvent(
          {
            clientId: order.clientId,
            dealId: order.dealId,
            actor,
            type: 'invoice.created',
            data: { invoiceId: p.id, orderId, provider: p.provider, amountUzs: money(amount) },
          },
          { tx },
        );
        await publishSales(
          tx,
          'invoice.created',
          { invoiceId: p.id, groupId, orderId, provider: p.provider, amountUzs: money(amount) },
          orderRooms(order),
        );
      }
    });
  }
  return {
    groupId,
    invoices: prepared.map((p) => ({
      id: p.id,
      provider: p.provider,
      amountUzs: money(amount),
      paymentUrl: p.paymentUrl,
      status: 'NEW',
    })),
    ...(errors.length ? { errors } : {}),
  };
}

const invoiceView = (i: {
  id: string;
  number: number;
  groupId: string;
  orderId: string;
  clientId: string;
  provider: string;
  amountUzs: Prisma.Decimal;
  status: string;
  paymentUrl: string;
  cancelReason: string | null;
  createdAt: Date;
  pendingAt: Date | null;
  paidAt: Date | null;
  cancelledAt: Date | null;
}) => ({ ...i, amountUzs: money(i.amountUzs) });

const invoiceSelect = {
  id: true,
  number: true,
  groupId: true,
  orderId: true,
  clientId: true,
  provider: true,
  amountUzs: true,
  status: true,
  paymentUrl: true,
  cancelReason: true,
  createdAt: true,
  pendingAt: true,
  paidAt: true,
  cancelledAt: true,
} as const;

export async function orderInvoices(actor: Actor, orderId: string) {
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { segment: true } });
  if (!o || o.segment !== actor.segment) throw new AppError('ORDER_NOT_FOUND');
  const rows = await prisma.invoice.findMany({
    where: { orderId },
    orderBy: { createdAt: 'desc' },
    select: invoiceSelect,
  });
  return { items: rows.map(invoiceView) };
}

/** `GET /orders/:id/invoices/share-text?groupId=` (4.10.3). */
export async function shareText(actor: Actor, orderId: string, groupId?: string) {
  const o = await prisma.order.findUnique({
    where: { id: orderId },
    select: { number: true, segment: true, client: { select: { locale: true } } },
  });
  if (!o || o.segment !== actor.segment) throw new AppError('ORDER_NOT_FOUND');
  const gid =
    groupId ??
    (
      await prisma.invoice.findFirst({
        where: { orderId },
        orderBy: { createdAt: 'desc' },
        select: { groupId: true },
      })
    )?.groupId;
  if (!gid) throw new AppError('INVOICE_NOT_FOUND');
  const invs = await prisma.invoice.findMany({
    where: { orderId, groupId: gid, status: { in: ['NEW', 'PENDING'] } },
    orderBy: { provider: 'asc' },
  });
  if (!invs.length) throw new AppError('INVOICE_NOT_FOUND');
  const [tpl, prefix] = await Promise.all([getSetting('payments.invoiceShareText'), orderPrefix()]);
  const names = new Map([...providers.values()].map((p) => [p.code, p.name]));
  const text = tpl[o.client.locale]
    .replaceAll('{number}', labelOf(prefix, o.number))
    .replaceAll('{amount}', formatUzs(invs[0]!.amountUzs))
    .replaceAll(
      '{links}',
      invs.map((i) => `${names.get(i.provider) ?? i.provider}: ${i.paymentUrl}`).join('\n'),
    );
  return { text };
}

/**
 * `GET /invoices` (4.10.3): joriy segment (buyurtma segmenti) bo'yicha (4.3). `status=PAID` da tartib
 * `paidAt desc, id desc`, kursor ham shu juftlik — sahifalar orasida qator tushib qolmaydi va
 * takrorlanmaydi. Boshqa holatda tartib va kursor `id` (uuid v7 — yaratilish tartibi).
 */
export async function listInvoices(
  actor: Actor,
  q: {
    status?: string | undefined;
    provider?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
    cursor?: string | undefined;
    limit: number;
  },
) {
  const tz = await getCompanyTimezone();
  const byPaid = q.status === 'PAID';
  let cursorWhere: Prisma.InvoiceWhereInput = {};
  if (q.cursor) {
    if (byPaid) {
      const [t, i] = Buffer.from(q.cursor, 'base64url').toString().split('|');
      const at = new Date(t ?? '');
      if (Number.isNaN(at.getTime()) || !UUID_RE.test(i ?? '')) {
        throw validationError({ cursor: ['INVALID'] });
      }
      cursorWhere = { OR: [{ paidAt: { lt: at } }, { paidAt: at, id: { lt: i! } }] };
    } else {
      if (!UUID_RE.test(q.cursor)) throw validationError({ cursor: ['INVALID'] });
      cursorWhere = { id: { lt: q.cursor } };
    }
  }
  const rows = await prisma.invoice.findMany({
    where: {
      order: { segment: actor.segment },
      ...(q.status ? { status: q.status as 'PAID' } : {}),
      ...(byPaid ? { paidAt: { not: null } } : {}),
      ...(q.provider ? { provider: q.provider } : {}),
      ...(q.from || q.to
        ? {
            createdAt: {
              ...(q.from ? { gte: zonedTimeToUtc(q.from, '00:00', tz) } : {}),
              ...(q.to ? { lt: zonedTimeToUtc(addDays(q.to, 1), '00:00', tz) } : {}),
            },
          }
        : {}),
      ...cursorWhere,
    },
    orderBy: byPaid ? [{ paidAt: 'desc' }, { id: 'desc' }] : { id: 'desc' },
    take: q.limit + 1,
    select: invoiceSelect,
  });
  const page = rows.slice(0, q.limit);
  const last = page.at(-1);
  const nextCursor =
    rows.length > q.limit && last
      ? byPaid
        ? Buffer.from(`${last.paidAt!.toISOString()}|${last.id}`).toString('base64url')
        : last.id
      : null;
  return { items: page.map(invoiceView), nextCursor };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// --- Provayder servislari (4.10.5) ---

async function lockInvoice(tx: Tx, invoiceId: string) {
  const head = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { orderId: true } });
  if (!head) throw new AppError('INVOICE_NOT_FOUND');
  // Tartib: Client → Deal → Order → Invoice.
  const order = await lockOrder(tx, head.orderId, SYSTEM_ACTOR);
  await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${invoiceId}::uuid FOR UPDATE`;
  const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  return { inv, order };
}

export async function getForPayment(invoiceId: string) {
  const i = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: {
      id: true,
      number: true,
      amountUzs: true,
      status: true,
      provider: true,
      order: { select: { number: true } },
    },
  });
  if (!i) throw new AppError('INVOICE_NOT_FOUND');
  return {
    id: i.id,
    number: i.number,
    amountUzs: money(i.amountUzs),
    status: i.status,
    provider: i.provider,
    orderNumber: labelOf(await orderPrefix(), i.order.number),
  };
}

export async function markPending(invoiceId: string, input: { providerTxId: string }) {
  try {
    return await transaction(async (tx) => {
      const { inv } = await lockInvoice(tx, invoiceId);
      if (inv.status === 'PENDING') {
        if (inv.providerTxId === input.providerTxId) return { result: 'ALREADY_PENDING' as const };
        throw new AppError('INVOICE_PENDING_EXISTS');
      }
      if (inv.status === 'PAID') throw new AppError('INVOICE_ALREADY_PAID');
      if (inv.status === 'CANCELLED') throw new AppError('INVOICE_CANCELLED');
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: 'PENDING',
          providerTxId: input.providerTxId,
          pendingAt: new Date(),
          version: { increment: 1 },
        },
      });
      return { result: 'OK' as const };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('INVOICE_PENDING_EXISTS');
    throw err;
  }
}

/** `invoices.markPaid` (4.10.6): bitta tranzaksiya. */
export async function markPaid(
  invoiceId: string,
  input: { providerTxId: string; amountUzs: string; paidAt?: Date | string },
) {
  try {
    return await transaction(async (tx) => {
      const { inv, order } = await lockInvoice(tx, invoiceId);
      if (inv.status === 'PAID') {
        if (inv.providerTxId === input.providerTxId) return { result: 'ALREADY_PAID' as const };
        throw new AppError('INVOICE_ALREADY_PAID');
      }
      if (inv.status === 'CANCELLED') throw new AppError('INVOICE_CANCELLED');
      if (!D(input.amountUzs).equals(inv.amountUzs)) throw new AppError('INVOICE_AMOUNT_MISMATCH');
      if (inv.status === 'PENDING' && inv.providerTxId && inv.providerTxId !== input.providerTxId) {
        throw new AppError('INVOICE_PENDING_EXISTS');
      }
      const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: 'PAID',
          paidAt,
          providerTxId: input.providerTxId,
          version: { increment: 1 },
        },
      });
      await tx.orderPayment.create({
        data: {
          orderId: order.id,
          method: inv.provider,
          methodName: providers.get(inv.provider)?.name ?? inv.provider,
          currency: 'UZS',
          amount: inv.amountUzs,
          amountUzs: inv.amountUzs,
          source: 'ONLINE',
          status: 'ACCEPTED',
          invoiceId,
          acceptedAt: paidAt,
        },
      });
      if (order.segment === 'RETAIL' && (order.status === 'NEW' || order.status === 'CONFIRMED')) {
        await reducePlannedForExcess(tx, order.id, order.totalUzs);
      }
      const m = await recalcOrderMoney(tx, order.id);
      const siblings = await tx.$queryRaw<
        Array<{ id: string; provider: string; providerTxId: string | null }>
      >`
        SELECT id, provider, "providerTxId" FROM "Invoice" WHERE "groupId" = ${inv.groupId}::uuid
          AND id <> ${invoiceId}::uuid AND status IN ('NEW', 'PENDING') ORDER BY id FOR UPDATE`;
      if (siblings.length) {
        await tx.invoice.updateMany({
          where: { id: { in: siblings.map((s) => s.id) } },
          data: {
            status: 'CANCELLED',
            cancelReason: 'SIBLING_PAID',
            cancelledAt: new Date(),
            version: { increment: 1 },
          },
        });
        closeAtProviders(tx, siblings);
      }
      const amountUzs = money(inv.amountUzs);
      await recordClientEvent(
        {
          clientId: order.clientId,
          dealId: order.dealId,
          actor: SYSTEM_ACTOR,
          type: 'invoice.paid',
          data: { invoiceId, orderId: order.id, provider: inv.provider, amountUzs },
        },
        { tx },
      );
      const rooms = orderRooms(order);
      await publishSales(
        tx,
        'invoice.paid',
        {
          invoiceId,
          orderId: order.id,
          clientId: order.clientId,
          provider: inv.provider,
          amountUzs,
        },
        rooms,
      );
      await publishSales(
        tx,
        'order.payment_changed',
        { orderId: order.id, acceptedUzs: money(m.acceptedUzs), paidUzs: money(m.paidUzs) },
        rooms,
      );
      return { result: 'OK' as const };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('INVOICE_ALREADY_PAID');
    throw err;
  }
}

/** `invoices.markCancelled` (4.10.5, 4.10.7): `PAID` hisobda — qaytarish. */
export async function markCancelled(
  invoiceId: string,
  input: { providerTxId?: string | null; reason: InvoiceCancelReason },
) {
  return transaction(async (tx) => {
    const { inv, order } = await lockInvoice(tx, invoiceId);
    if (inv.status === 'CANCELLED') return { result: 'ALREADY_CANCELLED' as const };
    const now = new Date();
    if (inv.status === 'PAID') {
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: 'CANCELLED',
          cancelReason: 'REFUNDED',
          cancelledAt: now,
          version: { increment: 1 },
        },
      });
      await tx.orderPayment.updateMany({
        where: { invoiceId, status: { not: 'VOIDED' } },
        data: { status: 'VOIDED', voidedAt: now },
      });
      const m = await recalcOrderMoney(tx, order.id);
      const amountUzs = money(inv.amountUzs);
      await recordClientEvent(
        {
          clientId: order.clientId,
          dealId: order.dealId,
          actor: SYSTEM_ACTOR,
          type: 'invoice.refunded',
          data: { invoiceId, orderId: order.id, provider: inv.provider, amountUzs },
        },
        { tx },
      );
      const rooms = orderRooms(order);
      await publishSales(
        tx,
        'invoice.refunded',
        {
          invoiceId,
          orderId: order.id,
          clientId: order.clientId,
          provider: inv.provider,
          amountUzs,
        },
        rooms,
      );
      await publishSales(
        tx,
        'order.payment_changed',
        { orderId: order.id, acceptedUzs: money(m.acceptedUzs), paidUzs: money(m.paidUzs) },
        rooms,
      );
      return { result: 'OK' as const };
    }
    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        status: 'CANCELLED',
        cancelReason: input.reason,
        cancelledAt: now,
        ...(input.providerTxId && !inv.providerTxId ? { providerTxId: input.providerTxId } : {}),
        version: { increment: 1 },
      },
    });
    return { result: 'OK' as const };
  });
}

/** Provayderda ham yopish (commit'dan keyin, xato bo'lsa faqat log). */
export function closeAtProviders(
  tx: Tx,
  invs: Array<{ id: string; provider: string; providerTxId: string | null }>,
) {
  afterCommit(tx, async () => {
    for (const i of invs) {
      const p = providers.get(i.provider);
      if (!p?.cancel) continue;
      await p
        .cancel({ id: i.id, ...(i.providerTxId ? { providerTxId: i.providerTxId } : {}) })
        .catch((err: unknown) =>
          logger.warn({ err, invoiceId: i.id }, 'provayderda hisob yopilmadi'),
        );
    }
  });
}

export const invoices = { getForPayment, markPending, markPaid, markCancelled };

// --- 9-modul ---

/**
 * `invoices.releasePending` (9.17.2, 9.17.3): provayder tranzaksiyasi bekor bo'lsa (Payme
 * `state = 1` bekor/12 soat, Click `error < 0`) hisob yana to'lanadigan `NEW` holatga qaytadi.
 * Faqat shu `providerTxId` bilan `PENDING` bo'lsa; aks holda hech narsa o'zgarmaydi.
 */
export async function releasePending(invoiceId: string, input: { providerTxId: string }) {
  return transaction(async (tx) => {
    const { inv } = await lockInvoice(tx, invoiceId);
    if (inv.status !== 'PENDING' || inv.providerTxId !== input.providerTxId) {
      return { result: 'NOT_PENDING' as const };
    }
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { status: 'NEW', providerTxId: null, pendingAt: null, version: { increment: 1 } },
    });
    return { result: 'OK' as const };
  });
}
