import type { Segment } from '@azauto/shared';
import { AppError, validationError } from '../../lib/errors.js';
import type { Tx } from '../../lib/prisma.js';
import { getSetting } from '../settings/settings.service.js';
import { D, max0, minDec, money, r2, sum, usdToUzs, uzsToUsd, ZERO, type Dec } from './money.js';

/** To'lov qatorlari va buyurtma pul hisobi (4.7). */

export interface PaymentInput {
  method: string;
  amount: string;
  firmCode?: string | null | undefined;
  currency?: 'UZS' | 'USD' | undefined;
}

export interface PaymentLine {
  method: string;
  methodName: string;
  currency: 'UZS' | 'USD';
  amount: Dec;
  amountUzs: Dec;
  firmCode: string | null;
}

/**
 * 4.7.4 tekshiruvlari. Nol summali qatorlar tashlab yuboriladi (ekrandagi bo'sh maydon).
 * `maxUzs` — kiritilgan to'lov oshmasligi kerak bo'lgan chegara.
 */
export async function validatePayments(
  inputs: PaymentInput[],
  o: { rate: Dec; maxUzs: Dec; requirePositive: boolean },
): Promise<{ lines: PaymentLine[]; totalUzs: Dec }> {
  const [methods, firms] = await Promise.all([
    getSetting('orders.paymentMethods'),
    getSetting('orders.paymentFirms'),
  ]);
  const seen = new Set<string>();
  const lines: PaymentLine[] = [];
  for (const [i, p] of inputs.entries()) {
    if (seen.has(p.method)) throw validationError({ [`payments.${i}.method`]: ['DUPLICATE'] });
    seen.add(p.method);
    const m = methods.find((x) => x.code === p.method && x.isActive !== false);
    if (!m) throw new AppError('ORDER_PAYMENT_METHOD_INVALID', { details: { method: p.method } });
    const amount = D(p.amount);
    if (amount.isZero()) continue;
    let firmCode: string | null = null;
    if (m.requiresFirm) {
      if (!p.firmCode || !firms.some((f) => f.code === p.firmCode)) {
        throw new AppError('ORDER_PAYMENT_FIRM_REQUIRED', { details: { method: p.method } });
      }
      firmCode = p.firmCode;
    }
    const currency = m.currency;
    lines.push({
      method: m.code,
      methodName: m.name,
      currency,
      amount,
      amountUzs: currency === 'USD' ? usdToUzs(amount, o.rate) : r2(amount),
      firmCode,
    });
  }
  const totalUzs = sum(lines.map((l) => l.amountUzs));
  if (totalUzs.greaterThan(o.maxUzs)) {
    throw new AppError('ORDER_PAYMENT_EXCEEDS_TOTAL', {
      details: { paidUzs: money(totalUzs), maxUzs: money(o.maxUzs) },
    });
  }
  if (o.requirePositive && totalUzs.isZero()) throw new AppError('ORDER_PAYMENT_REQUIRED');
  return { lines, totalUzs };
}

/** Bitta to'lov usuli (4.9.4): valyuta so'rovdan yoki usul sozlamasidan. */
export async function validateSinglePayment(p: PaymentInput, rate: Dec): Promise<PaymentLine> {
  const methods = await getSetting('orders.paymentMethods');
  const m = methods.find((x) => x.code === p.method && x.isActive !== false);
  if (!m) throw new AppError('ORDER_PAYMENT_METHOD_INVALID', { details: { method: p.method } });
  if (p.currency && p.currency !== m.currency) {
    throw validationError({ currency: ['METHOD_CURRENCY_MISMATCH'] });
  }
  let firmCode: string | null = null;
  if (m.requiresFirm) {
    const firms = await getSetting('orders.paymentFirms');
    if (!p.firmCode || !firms.some((f) => f.code === p.firmCode)) {
      throw new AppError('ORDER_PAYMENT_FIRM_REQUIRED');
    }
    firmCode = p.firmCode;
  }
  const amount = D(p.amount);
  if (amount.isZero()) throw validationError({ amount: ['MUST_BE_POSITIVE'] });
  return {
    method: m.code,
    methodName: m.name,
    currency: m.currency,
    amount,
    amountUzs: m.currency === 'USD' ? usdToUzs(amount, rate) : r2(amount),
    firmCode,
  };
}

/**
 * `recalcOrderMoney(tx, orderId)` (4.7.3): `paidUzs` va `acceptedUzs` to'lov qatorlari
 * yig'indisidan, `updatedAt` ham yangilanadi. Har safar to'liq yig'indi.
 */
export async function recalcOrderMoney(
  tx: Tx,
  orderId: string,
): Promise<{ paidUzs: Dec; acceptedUzs: Dec }> {
  const rows = await tx.$queryRaw<Array<{ paidUzs: string; acceptedUzs: string }>>`
    UPDATE "Order" o SET
      "paidUzs" = s.paid, "acceptedUzs" = s.accepted, "updatedAt" = now(), version = o.version + 1
    FROM (
      SELECT
        COALESCE(SUM("amountUzs") FILTER (WHERE status IN ('PLANNED', 'ACCEPTED')), 0) AS paid,
        COALESCE(SUM("amountUzs") FILTER (WHERE status = 'ACCEPTED'), 0) AS accepted
      FROM "OrderPayment" WHERE "orderId" = ${orderId}::uuid
    ) s
    WHERE o.id = ${orderId}::uuid
    RETURNING o."paidUzs"::text AS "paidUzs", o."acceptedUzs"::text AS "acceptedUzs"`;
  const r = rows[0]!;
  return { paidUzs: D(r.paidUzs), acceptedUzs: D(r.acceptedUzs) };
}

/**
 * 4.7.5: online to'lovdan keyin kiritilgan to'lov jamidan oshsa, ortig'i `PLANNED` so'm
 * qatorlaridan ayriladi — avval `CASH`, keyin qolganlari (`createdAt desc`). 0 ga tushgan qator
 * `VOIDED` (summasi saqlanadi — tarix va CHECK uchun). USD qatorlarga tegilmaydi.
 */
export async function reducePlannedForExcess(
  tx: Tx,
  orderId: string,
  totalUzs: Dec,
): Promise<void> {
  const lines = await tx.orderPayment.findMany({
    where: { orderId, status: { in: ['PLANNED', 'ACCEPTED'] } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  let excess = sum(lines.map((l) => D(l.amountUzs))).minus(totalUzs);
  if (!excess.greaterThan(0)) return;
  const planned = lines
    .filter((l) => l.status === 'PLANNED' && l.currency === 'UZS')
    .sort((a, b) => (a.method === 'CASH' ? -1 : 0) - (b.method === 'CASH' ? -1 : 0));
  for (const l of planned) {
    if (!excess.greaterThan(0)) break;
    const cut = minDec(D(l.amountUzs), excess);
    const left = D(l.amountUzs).minus(cut);
    excess = excess.minus(cut);
    if (left.isZero()) {
      await tx.orderPayment.update({
        where: { id: l.id },
        data: { status: 'VOIDED', voidedAt: new Date() },
      });
    } else {
      await tx.orderPayment.update({
        where: { id: l.id },
        data: { amount: left, amountUzs: left },
      });
    }
  }
}

/** Hisoblanadigan maydonlar (4.7.3): saqlanmaydi. */
export function orderTotals(o: {
  segment: Segment;
  status: string;
  totalUzs: Dec;
  paidUzs: Dec;
  acceptedUzs: Dec;
  rate: Dec;
}) {
  const total = D(o.totalUzs);
  const paid = D(o.paidUzs);
  const accepted = D(o.acceptedUzs);
  const unpaid = total.minus(accepted);
  const base = {
    totalUzs: money(total),
    totalUsd: money(uzsToUsd(total, o.rate)),
    paidUzs: money(paid),
    acceptedUzs: money(accepted),
    plannedUzs: money(paid.minus(accepted)),
    unpaidUzs: money(unpaid),
    overpaidUzs: money(max0(accepted.minus(total))),
  };
  return o.segment === 'WHOLESALE'
    ? { ...base, debtUzs: money(o.status === 'CANCELLED' ? ZERO : max0(unpaid)) }
    : { ...base, discountUzs: money(max0(total.minus(paid))) };
}

export const paidRatio = (total: Dec, accepted: Dec): Dec =>
  total.greaterThan(0) ? minDec(D(1), D(accepted).dividedBy(total)) : ZERO;
