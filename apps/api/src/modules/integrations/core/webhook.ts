import type { Job } from 'bullmq';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { getQueue, QUEUES } from '../../../lib/queue.js';
import { redis } from '../../../lib/redis.js';
import { processInboundJob } from '../../conversations/inbound.js';
import '../integrations.events.js';
import { touchEvent } from './integrations.service.js';
import { getInboxHandler, type InboxItem } from './registry.js';

/**
 * `WebhookIntake` (9.2.3): imzo tekshirilgan tana bo'laklarga ajratilgan → `WebhookInbox`ga
 * `INSERT … ON CONFLICT (provider, dedupeKey) DO NOTHING` → yangi qatorlar navbatga
 * (`jobId = inbox.id`) → darhol `200`. Biznes mantiq so'rov ichida bajarilmaydi.
 *
 * Qaror (9.30 ga): kanal provayderlarining bo'laklari ham `integrations-inbound` navbatidan
 * o'tadi; worker 2-modul `processInboundJob` ni (`parseWebhook` → `processInboundEvent`)
 * o'zi chaqiradi. Shunda inbox holati (`DONE`/`FAILED`) aniq va qayta urinish bitta joyda.
 */

export interface IntakeChunk {
  dedupeKey: string;
  /** Tartib guruhi `{integrationId}:{chatExternalId}` (log va kelajakdagi guruhlash uchun). */
  groupKey?: string | null;
  /** Kanal provayderi: 2-modul `ChannelAccount.id`. Berilsa — 2-modul inbound oqimi. */
  accountId?: string | null;
  payload: unknown;
}

/** Qayta urinishlar: 5 s, 30 s, 2 daq, 10 daq, 30 daq (9.2.3). */
export const INBOX_DELAYS_MS = [5_000, 30_000, 120_000, 600_000, 1_800_000];
export const inboxConfig = { delaysMs: INBOX_DELAYS_MS, staleMs: 120_000 };

export function inboxBackoff(attemptsMade: number): number {
  const d = inboxConfig.delaysMs;
  return d[Math.min(attemptsMade - 1, d.length - 1)] ?? 5_000;
}

const jobOpts = (jobId: string) => ({
  jobId,
  attempts: inboxConfig.delaysMs.length + 1,
  backoff: { type: 'inbox' },
  removeOnComplete: { count: 2000 },
  removeOnFail: { count: 5000 },
});

async function enqueue(id: string, jobId = id): Promise<boolean> {
  try {
    await getQueue(QUEUES.integrationsInbound).add('inbox', { inboxId: id }, jobOpts(jobId));
    return true;
  } catch (err) {
    // Redis o'chiq: qator `PENDING` qoladi, har daqiqalik tekshiruv qayta qo'yadi (9.2.3).
    logger.warn({ err, inboxId: id }, "webhook navbatga qo'yilmadi");
    return false;
  }
}

/**
 * Bo'laklarni yozadi va navbatga qo'yadi. Takrorlar jimgina tashlanadi.
 * `enqueue = false` — sinxron protokollar (Payme/Click) uchun: faqat tekshiruv yozuvi.
 */
export async function intake(
  provider: string,
  integrationId: string | null,
  chunks: IntakeChunk[],
  o: { enqueue?: boolean; status?: 'PENDING' | 'DONE' } = {},
): Promise<{ inserted: string[]; duplicates: number }> {
  if (!chunks.length) return { inserted: [], duplicates: 0 };
  const rows = await prisma.webhookInbox.createManyAndReturn({
    data: chunks.map((c) => ({
      provider,
      integrationId,
      accountId: c.accountId ?? null,
      dedupeKey: c.dedupeKey.slice(0, 300),
      groupKey: c.groupKey ?? null,
      payload: c.payload ?? {},
      status: o.status ?? 'PENDING',
      ...(o.status === 'DONE' ? { processedAt: new Date() } : {}),
    })),
    skipDuplicates: true,
    select: { id: true },
  });
  if (integrationId) void touchEvent(integrationId);
  if (o.enqueue !== false && o.status !== 'DONE') {
    for (const r of rows) await enqueue(r.id);
  }
  return { inserted: rows.map((r) => r.id), duplicates: chunks.length - rows.length };
}

const lockKey = (id: string) => `inbox:lock:${id}`;

/** `integrations-inbound` worker'i. */
export async function processInboxJob(job: Job<{ inboxId: string }>): Promise<unknown> {
  const { inboxId } = job.data;
  const got = await redis.set(lockKey(inboxId), job.id ?? '1', 'EX', 300, 'NX');
  if (!got) throw new Error('inbox band (boshqa worker ishlayapti)');
  try {
    const row = await prisma.webhookInbox.findUnique({ where: { id: inboxId } });
    if (!row || row.status !== 'PENDING') return { skipped: true };
    const item: InboxItem = {
      id: row.id,
      provider: row.provider,
      integrationId: row.integrationId,
      accountId: row.accountId,
      dedupeKey: row.dedupeKey,
      payload: row.payload,
      attempts: row.attempts,
    };
    let status: 'DONE' | 'SKIPPED' = 'DONE';
    try {
      if (row.accountId) {
        await processInboundJob({
          data: { accountId: row.accountId, raw: row.payload },
        } as Job<{ accountId: string; raw: unknown }>);
        if (row.integrationId) void touchEvent(row.integrationId, true);
      } else {
        const handler = getInboxHandler(row.provider);
        if (!handler)
          throw new AppError('INTEGRATION_NOT_CONNECTED', { details: { provider: row.provider } });
        if ((await handler(item)) === 'SKIPPED') status = 'SKIPPED';
      }
    } catch (err) {
      const isLast = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      const message = err instanceof Error ? err.message : String(err);
      await prisma.webhookInbox.update({
        where: { id: inboxId },
        data: {
          attempts: { increment: 1 },
          error: message.slice(0, 1000),
          ...(isLast ? { status: 'FAILED', processedAt: new Date() } : {}),
        },
      });
      if (isLast) {
        await domainEvents.emit('integration.inbound_failed', {
          inboxId,
          provider: row.provider,
          error: message.slice(0, 500),
        });
        return { failed: true };
      }
      throw err;
    }
    await prisma.webhookInbox.update({
      where: { id: inboxId },
      data: { status, processedAt: new Date(), attempts: { increment: 1 }, error: null },
    });
    return { status };
  } finally {
    await redis.del(lockKey(inboxId));
  }
}

/** Har daqiqada: 2 daqiqadan beri `PENDING` qatorlar qayta navbatga (yo'qolishdan himoya). */
export async function requeueStaleInbox(now = new Date()): Promise<number> {
  const rows = await prisma.webhookInbox.findMany({
    where: { status: 'PENDING', receivedAt: { lt: new Date(now.getTime() - inboxConfig.staleMs) } },
    select: { id: true },
    orderBy: { receivedAt: 'asc' },
    take: 500,
  });
  const bucket = Math.floor(now.getTime() / 60_000);
  let n = 0;
  for (const r of rows) if (await enqueue(r.id, `${r.id}-s${bucket}`)) n++;
  return n;
}

/** Admin: `POST /api/v1/integrations/inbox/:id/retry`. */
export async function retryInbox(id: string) {
  const row = await prisma.webhookInbox.findUnique({ where: { id }, select: { id: true } });
  if (!row) throw new AppError('INBOX_NOT_FOUND');
  await prisma.webhookInbox.update({
    where: { id },
    data: { status: 'PENDING', error: null, processedAt: null },
  });
  // BullMQ maxsus `jobId`da ':' taqiqlangan (aks holda `add` xato beradi va ish 2 daqiqa kechikadi).
  await enqueue(id, `${id}-r${Date.now()}`);
  return { id, status: 'PENDING' as const };
}

export async function listInbox(q: {
  status?: 'PENDING' | 'DONE' | 'FAILED' | 'SKIPPED';
  provider?: string;
  cursor?: string;
  limit: number;
}) {
  const rows = await prisma.webhookInbox.findMany({
    where: {
      ...(q.status ? { status: q.status } : {}),
      ...(q.provider ? { provider: q.provider } : {}),
      ...(q.cursor ? { id: { lt: q.cursor } } : {}),
    },
    orderBy: { id: 'desc' },
    take: q.limit + 1,
    select: {
      id: true,
      provider: true,
      integrationId: true,
      accountId: true,
      dedupeKey: true,
      status: true,
      attempts: true,
      error: true,
      receivedAt: true,
      processedAt: true,
    },
  });
  const items = rows.slice(0, q.limit);
  return { items, nextCursor: rows.length > q.limit ? items[items.length - 1]!.id : null };
}

/** Holat tekshiruvi `integrations.inbox` (9.21). */
export async function inboxHealth(now = new Date()) {
  const hourAgo = new Date(now.getTime() - 3600_000);
  const [failed, pending, oldest] = await Promise.all([
    prisma.webhookInbox.count({ where: { status: 'FAILED', processedAt: { gte: hourAgo } } }),
    prisma.webhookInbox.count({ where: { status: 'PENDING' } }),
    prisma.webhookInbox.findFirst({
      where: { status: 'PENDING' },
      orderBy: { receivedAt: 'asc' },
      select: { receivedAt: true },
    }),
  ]);
  const oldestMin = oldest ? (now.getTime() - oldest.receivedAt.getTime()) / 60_000 : 0;
  return { failed, pending, oldestMin };
}
