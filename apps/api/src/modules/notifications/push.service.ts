import type { Job } from 'bullmq';
import { sendNotification } from 'web-push';
import { pushText, type PushPayload, type PushSubscribeBody, type PushType } from '@azauto/shared';
import { env, webPushEnabled } from '../../config/env.js';
import type { Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { prisma, type Db } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { getBasicUsers } from '../users/users.service.js';

/** Web Push (VAPID) va FCM yuborish (3.17). */

export const PUSH_MAX_FAILS = 5;
export const PUSH_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2000 },
  removeOnComplete: 1000,
  removeOnFail: 5000,
} as const;

// --- Transport (Web Push) ---

export interface WebPushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Xato `statusCode` bilan (`web-push` `WebPushError` kabi). */
export type WebPushTransport = (sub: WebPushSub, body: string) => Promise<void>;

const defaultTransport: WebPushTransport = async (sub, body) => {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
    throw new Error("Web Push o'chiq (VAPID kalitlari yo'q)");
  }
  await sendNotification(sub, body, {
    TTL: 86_400,
    urgency: 'high',
    vapidDetails: {
      subject: env.VAPID_SUBJECT,
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    },
  });
};

let transport: WebPushTransport = defaultTransport;

/** Testlar uchun: tashqi xizmatga chiqmasdan javobni soxtalashtirish. `null` — standart. */
export function setWebPushTransport(t: WebPushTransport | null): void {
  transport = t ?? defaultTransport;
}

// --- FCM adapteri (9-modul) ---

export type PushSendResult = 'OK' | 'GONE' | 'ERROR';
export interface PushSender {
  send(sub: { endpoint: string }, payload: PushPayload): Promise<PushSendResult>;
}

const senders = new Map<'FCM', PushSender>();

export function registerPushSender(kind: 'FCM', sender: PushSender | null): void {
  if (sender) senders.set(kind, sender);
  else senders.delete(kind);
}

// --- Obunalar (3.17.3) ---

/** VAPID kalitlari yo'q bo'lsa Web Push o'chiq: `publicKey: null` (xatosiz, F.16.8). */
export function getVapidPublicKey(): { publicKey: string | null } {
  return { publicKey: env.VAPID_PUBLIC_KEY ?? null };
}

export async function subscribePush(
  actor: Actor,
  body: PushSubscribeBody,
  userAgent: string | undefined,
): Promise<{ id: string }> {
  const type: PushType = body.type;
  if (type === 'WEBPUSH') {
    let url: URL | null;
    try {
      url = new URL(body.endpoint);
    } catch {
      url = null;
    }
    if (!url || url.protocol !== 'https:' || !body.keys) {
      throw new AppError('PUSH_SUBSCRIPTION_INVALID');
    }
  }
  const data = {
    userId: actor.userId,
    sessionId: actor.sessionId,
    type,
    p256dh: type === 'WEBPUSH' ? body.keys!.p256dh : null,
    auth: type === 'WEBPUSH' ? body.keys!.auth : null,
    userAgent: userAgent?.slice(0, 500) ?? null,
    failCount: 0,
  };
  const sub = await prisma.pushSubscription.upsert({
    where: { endpoint: body.endpoint },
    create: { endpoint: body.endpoint, ...data },
    update: data,
    select: { id: true },
  });
  return sub;
}

export async function unsubscribePush(actor: Actor, endpoint: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: actor.userId } });
}

/** `session.revoked` (3.17.4): shu sessiya obunalari o'chiriladi. */
export async function deleteSessionSubscriptions(sessionId: string, db: Db = prisma) {
  await db.pushSubscription.deleteMany({ where: { sessionId } });
}

// --- Yuborish (3.17.5) ---

interface PushJobData {
  subscriptionId: string;
  payload: PushPayload & { ts: number };
}

/** `sendPush(userIds, payload)` (S.2.8): har obunaga alohida `push.send` ishi. */
export async function sendPush(userIds: string[], payload: PushPayload): Promise<void> {
  await sendPushEach([...new Set(userIds)].map((userId) => ({ userId, payload })));
}

async function sendPushEach(items: Array<{ userId: string; payload: PushPayload }>) {
  if (!items.length) return;
  const subs = await prisma.pushSubscription.findMany({
    where: { userId: { in: items.map((i) => i.userId) } },
    select: { id: true, userId: true, type: true },
  });
  if (!subs.length) return;
  const subsByUser = new Map<string, string[]>();
  for (const s of subs) {
    if (s.type === 'FCM' && !senders.has('FCM')) continue;
    // Web Push o'chiq (VAPID yo'q) bo'lsa transport tashqi sozlangan bo'lmasa navbatga qo'yilmaydi.
    if (s.type !== 'FCM' && !webPushEnabled && transport === defaultTransport) continue;
    subsByUser.set(s.userId, [...(subsByUser.get(s.userId) ?? []), s.id]);
  }
  const ts = Date.now();
  const jobs = items.flatMap((i) =>
    (subsByUser.get(i.userId) ?? []).map((subscriptionId) => ({
      name: 'push.send',
      data: { subscriptionId, payload: { ...i.payload, ts } } satisfies PushJobData,
      opts: PUSH_JOB_OPTIONS,
    })),
  );
  if (jobs.length) await getQueue(QUEUES.push).addBulk(jobs);
}

/**
 * Xodim tilida (`User.locale`) push matni (3.17.5). `code` — `packages/shared/i18n/push.ts`
 * lug'atidagi kalit; lug'atda yo'q bo'lsa push yuborilmaydi.
 */
export async function sendLocalizedPush(
  userIds: string[],
  code: string,
  params: Record<string, string>,
  target: { url: string; tag: string },
): Promise<void> {
  await sendLocalizedPushMany(
    [...new Set(userIds)].map((userId) => ({ userId, code, params, ...target })),
  );
}

export interface LocalizedPush {
  userId: string;
  code: string;
  params: Record<string, string>;
  url: string;
  tag: string;
}

/** Ko'p xodimga turli matn (masalan `tasks.duePush`): bitta foydalanuvchilar so'rovi. */
export async function sendLocalizedPushMany(items: LocalizedPush[]): Promise<void> {
  if (!items.length) return;
  const users = new Map(
    (await getBasicUsers([...new Set(items.map((i) => i.userId))])).map((u) => [u.id, u]),
  );
  const out: Array<{ userId: string; payload: PushPayload }> = [];
  for (const i of items) {
    const u = users.get(i.userId);
    if (!u?.isActive) continue;
    const t = pushText(u.locale, i.code, i.params);
    if (t) out.push({ userId: u.id, payload: { ...t, url: i.url, tag: i.tag } });
  }
  await sendPushEach(out);
}

async function markFailed(id: string): Promise<void> {
  const s = await prisma.pushSubscription.update({
    where: { id },
    data: { failCount: { increment: 1 } },
    select: { failCount: true },
  });
  if (s.failCount > PUSH_MAX_FAILS) await prisma.pushSubscription.deleteMany({ where: { id } });
}

/** `push.send` worker'i: natija bo'yicha obunani tozalash (3.17.4). */
export async function processPushJob(job: Job<PushJobData>): Promise<string> {
  const sub = await prisma.pushSubscription.findUnique({ where: { id: job.data.subscriptionId } });
  if (!sub) return 'NO_SUBSCRIPTION';
  let result: PushSendResult;
  if (sub.type === 'FCM') {
    const sender = senders.get('FCM');
    if (!sender) return 'NO_SENDER';
    const { ts: _ts, ...payload } = job.data.payload;
    result = await sender.send({ endpoint: sub.endpoint }, payload).catch((err: unknown) => {
      logger.warn({ err, subscriptionId: sub.id }, 'FCM push xato');
      return 'ERROR' as const;
    });
  } else {
    try {
      await transport(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh ?? '', auth: sub.auth ?? '' } },
        JSON.stringify(job.data.payload),
      );
      result = 'OK';
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      result = status === 404 || status === 410 ? 'GONE' : 'ERROR';
      if (result === 'ERROR') logger.warn({ err, subscriptionId: sub.id }, 'Web Push xato');
    }
  }
  if (result === 'GONE') {
    await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
  } else if (result === 'ERROR') {
    // Bitta xabar `failCount` ni bir marta oshiradi: faqat oxirgi urinishda (3.17.4).
    if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) await markFailed(sub.id);
    throw new Error('push yuborilmadi');
  } else {
    await prisma.pushSubscription.updateMany({
      where: { id: sub.id },
      data: { failCount: 0, lastSuccessAt: new Date() },
    });
  }
  return result;
}
