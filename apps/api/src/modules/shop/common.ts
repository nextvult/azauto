import type { ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import type { Tx } from '../../lib/prisma.js';
import { addDays, localDate, zonedTimeToUtc } from '../../lib/time.js';
import { orders } from '../sales/sales.contract.js';
import { getCompanyTimezone } from '../settings/settings.service.js';

/** Do'kon yordamchilari: kompaniya zonasidagi kun va kursor. */

/** `[kun 00:00, keyingi kun 00:00)` kompaniya zonasida. */
export async function dayRange(date?: string): Promise<{ date: string; from: Date; to: Date }> {
  const tz = await getCompanyTimezone();
  const d = date ?? localDate(new Date(), tz);
  return {
    date: d,
    from: zonedTimeToUtc(d, '00:00', tz),
    to: zonedTimeToUtc(addDays(d, 1), '00:00', tz),
  };
}

/** Bir xil formatdagi kursor: `[sortKey ISO, id]` base64url. */
export function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString('base64url');
}

export function decodeCursor(s: string | undefined): { at: Date; id: string } | null {
  if (!s) return null;
  try {
    const [at, id] = JSON.parse(Buffer.from(s, 'base64url').toString()) as [string, string];
    const d = new Date(at);
    if (Number.isNaN(d.getTime()) || typeof id !== 'string') return null;
    return { at: d, id };
  } catch {
    return null;
  }
}

/**
 * 4-modul buyurtmasini bekor qilish (`orders.cancel`). 4-modul jadvali o'qilmaydi (S.1.2): holatni
 * `orders.cancel` o'zi tekshiradi. U allaqachon bekor bo'lsa (CRM'da bekor qilingan, `order.cancelled`
 * tinglovchisi hali ishlamagan) — xato emas. Boshqa holatda (masalan «Mijozga berildi») — `fail()`.
 */
export async function cancelLinkedOrder(
  orderId: string,
  reason: string,
  actor: ServiceActor,
  tx: Tx,
  fail: () => AppError,
): Promise<void> {
  try {
    await orders.cancel(orderId, { reason }, actor, { tx });
  } catch (err) {
    if (!(err instanceof AppError && err.code === 'ORDER_INVALID_STATUS')) throw err;
    if (err.details?.status !== 'CANCELLED') throw fail();
  }
}
