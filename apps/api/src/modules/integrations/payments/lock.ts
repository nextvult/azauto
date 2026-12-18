import { randomUUID } from 'node:crypto';
import { logger } from '../../../lib/logger.js';
import { redis } from '../../../lib/redis.js';
import { intake } from '../core/webhook.js';

/**
 * To'lov mutexi (9.17): `lock:pay:{invoiceId}`. 4-modul servislari har biri o'z tranzaksiyasini
 * ochadi, shuning uchun provayder tranzaksiyasi qatori va hisob holati bir qulf ostida
 * o'zgaradi. Qo'shimcha himoya — DB noyob indekslari (`paymeId`, `state = 1`, `clickTransId`).
 */

const TTL_MS = 30_000;
const WAIT_MS = 10_000;

const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0`;

export class PayLockBusy extends Error {
  constructor() {
    super("to'lov qulfi band");
    this.name = 'PayLockBusy';
  }
}

export async function withPayLock<T>(invoiceId: string, fn: () => Promise<T>): Promise<T> {
  const key = `lock:pay:${invoiceId}`;
  const me = randomUUID();
  const until = Date.now() + WAIT_MS;
  for (;;) {
    const ok = await redis.set(key, me, 'PX', TTL_MS, 'NX');
    if (ok) break;
    if (Date.now() > until) throw new PayLockBusy();
    await new Promise((r) => setTimeout(r, 25 + Math.random() * 25));
  }
  try {
    return await fn();
  } finally {
    await redis.eval(RELEASE, 1, key, me);
  }
}

/**
 * Payme/Click so'rovi va bizning javobimiz `WebhookInbox`ga (`DONE`) — tekshiruv izi (9.2.3
 * istisnosi). Har so'rov alohida qator (takror so'rov ham ko'rinadi). Yozilmasa to'lov
 * javobi buzilmaydi, faqat log.
 */
export async function recordPaymentRequest(
  provider: 'payme' | 'click',
  integrationId: string,
  r: { key: string; request: unknown; response: unknown },
): Promise<void> {
  try {
    await intake(
      provider,
      integrationId,
      [
        {
          dedupeKey: `${r.key}:${randomUUID()}`,
          payload: { request: r.request, response: r.response },
        },
      ],
      { enqueue: false, status: 'DONE' },
    );
  } catch (err) {
    logger.warn({ err, provider, integrationId }, "to'lov so'rovi inbox'ga yozilmadi");
  }
}
