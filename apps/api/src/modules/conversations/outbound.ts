import { DelayedError, type Job } from 'bullmq';
import { MESSAGE_STATUS_RANK, type FailReason } from '@azauto/shared';
import { integrationsMode } from '../../config/env.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { logger } from '../../lib/logger.js';
import { prisma, transaction, type Prisma, type Tx } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { redis } from '../../lib/redis.js';
import { fileView, fileSelect, openFileStream } from '../files/files.service.js';
import { getSetting } from '../settings/settings.service.js';
import { lockClient, syncLastMessageStatus, type MessageRow } from './append.js';
import {
  getAdapter,
  identityView,
  loadAccount,
  sandboxOutboundHook,
  type OutboundSendRequest,
  type SendResult,
} from './channels.js';
import { emitMessageUpdated } from './conv.events.js';
import { conversationChanged } from './realtime.js';
import { markConversationReplied } from './replied.js';

/**
 * `outbound` navbati va worker (2.7.4). Bitta ish = bitta `batchId`; batch xabarlari tartib
 * bilan yuboriladi; bir mijozga ikki batch bir vaqtda ketmaydi (Redis qulfi).
 */

export const outboundConfig = {
  /** Qayta urinishlar orasidagi kechikishlar (2.7.4: 15 s, 45 s, 120 s). Testlarda kichraytiriladi. */
  retryDelaysMs: [15_000, 45_000, 120_000],
  sendTimeoutMs: 30_000,
  lockTtlMs: 60_000,
  busyDelayMs: 500,
  /** Shuncha vaqtdan beri `QUEUED` va ishi yo'q xabarlar qayta navbatga qo'yiladi. */
  stuckAfterMs: 120_000,
};

export interface OutboundJobData {
  batchId: string;
  clientId: string;
}

const JOBS_HASH = 'outbound:jobs';

/** `WINDOW_EXPIRED` ning kanalga xos `detail`i (9.28; 9.6.6, 9.7, 9.8.3). */
const WINDOW_DETAIL: Partial<Record<string, string>> = {
  INSTAGRAM: 'IG_WINDOW_CLOSED',
  MESSENGER: 'MSG_WINDOW_CLOSED',
  WHATSAPP: 'WA_WINDOW_CLOSED',
};

/** Commit'dan keyin chaqiriladi. Birinchi ish `jobId = batchId`, qayta yuborishda yangi ID. */
export async function enqueueOutbound(
  batchId: string,
  clientId: string,
  opts: { fresh?: boolean } = {},
): Promise<string> {
  const retries = await getSetting('messages.outboundRetries');
  const jobId = opts.fresh ? `${batchId}-${Date.now().toString(36)}` : batchId;
  await redis.hset(JOBS_HASH, batchId, jobId);
  await getQueue(QUEUES.outbound).add('send', { batchId, clientId } satisfies OutboundJobData, {
    jobId,
    attempts: 1 + retries,
    backoff: { type: 'outbound' },
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 5000 },
  });
  return jobId;
}

/** BullMQ `settings.backoffStrategy` (worker'da ulanadi). */
export function outboundBackoff(attemptsMade: number): number {
  const d = outboundConfig.retryDelaysMs;
  return d[Math.min(attemptsMade - 1, d.length - 1)] ?? d.at(-1) ?? 1000;
}

class RetryableSendError extends Error {
  constructor(readonly reason: string) {
    super(`yuborish qayta urinadi: ${reason}`);
    this.name = 'RetryableSendError';
  }
}

async function withTimeout(p: Promise<SendResult>, ms: number): Promise<SendResult> {
  let t: NodeJS.Timeout | undefined;
  const timeout = new Promise<SendResult>((resolve) => {
    t = setTimeout(
      () =>
        resolve({
          ok: false,
          reason: 'NETWORK_ERROR',
          retryable: false,
          ambiguous: true,
          detail: 'timeout',
        }),
      ms,
    );
  });
  try {
    return await Promise.race([p, timeout]);
  } catch (err) {
    return {
      ok: false,
      reason: 'PROVIDER_ERROR',
      retryable: false,
      detail: String(err).slice(0, 500),
    };
  } finally {
    clearTimeout(t);
  }
}

/** `FAILED` + hodisa (2.7.4). Faqat `QUEUED`dan. */
export async function failMessage(
  m: Pick<
    MessageRow,
    | 'id'
    | 'clientId'
    | 'userId'
    | 'authorType'
    | 'channel'
    | 'channelAccountId'
    | 'purpose'
    | 'idempotencyKey'
  >,
  reason: FailReason,
  detail: string | null,
  tx?: Tx,
): Promise<boolean> {
  const run = async (t: Tx) => {
    await lockClient(t, m.clientId);
    const now = new Date();
    const n = await t.message.updateMany({
      where: { id: m.id, status: 'QUEUED' },
      data: {
        status: 'FAILED',
        failReason: reason,
        failDetail: detail?.slice(0, 500) ?? null,
        failedAt: now,
      },
    });
    if (!n.count) return false;
    await syncLastMessageStatus(t, m.clientId, m.id, 'FAILED');
    await domainEvents.emit(
      'message.failed',
      {
        messageId: m.id,
        clientId: m.clientId,
        userId: m.userId,
        authorType: m.authorType,
        channel: m.channel,
        accountId: m.channelAccountId,
        reason,
        purpose: m.purpose,
        idempotencyKey: m.idempotencyKey,
      },
      { tx: t },
    );
    await emitMessageUpdated(t, m.id, { status: 'FAILED', failReason: reason, failedAt: now });
    conversationChanged(t, m.clientId);
    return true;
  };
  return tx ? run(tx) : transaction(run);
}

/** Muvaffaqiyatli yuborish natijasini saqlash. */
async function markSent(
  m: MessageRow,
  r: Extract<SendResult, { ok: true }>,
  warnings: string[],
  sandbox = false,
) {
  await transaction(async (tx) => {
    await lockClient(tx, m.clientId);
    const at = r.at ?? new Date();
    const status = r.status ?? 'SENT';
    const payload = (m.payload ?? {}) as Record<string, unknown>;
    const n = await tx.message.updateMany({
      where: { id: m.id, status: 'QUEUED' },
      data: {
        status,
        sentAt: at,
        ...(status === 'DELIVERED' ? { deliveredAt: at } : {}),
        failReason: null,
        failDetail: null,
        ...(warnings.length ? { payload: { ...payload, warnings } } : {}),
        ...(sandbox && !warnings.length ? { payload: payload as Prisma.InputJsonValue } : {}),
      },
    });
    if (!n.count) return;
    if (m.channelAccountId) {
      await tx.messageExternalRef.createMany({
        data: r.externalIds.map((externalId, part) => ({
          messageId: m.id,
          channelAccountId: m.channelAccountId!,
          externalId,
          part,
        })),
        skipDuplicates: true,
      });
    }
    // 2.7.5: xodim javobi birinchi marta kanalga ketdi.
    // Tartib muhim: avval `Deal` (ichida), keyin `Conversation` — `lockClient` izohiga qarang.
    if (m.authorType === 'USER' || m.authorType === 'EXTERNAL') {
      await markConversationReplied(
        { clientId: m.clientId, userId: m.userId, via: 'MESSAGE', at: m.occurredAt },
        { tx },
      );
    }
    await syncLastMessageStatus(tx, m.clientId, m.id, status);
    await domainEvents.emit(
      'message.sent',
      {
        messageId: m.id,
        clientId: m.clientId,
        dealId: m.dealId,
        segment: m.segment,
        authorType: m.authorType,
        userId: m.userId,
        channel: m.channel,
        accountId: m.channelAccountId,
        purpose: m.purpose,
        at: at.toISOString(),
      },
      { tx },
    );
    await emitMessageUpdated(tx, m.id, {
      status,
      sentAt: at,
      ...(warnings.length ? { warnings } : {}),
    });
    conversationChanged(tx, m.clientId);
  });
}

/** Bitta xabar: `done` — keyingisiga o'tiladi; `retry` — batch to'xtaydi va ish qayta uriniladi. */
async function sendOne(
  m: MessageRow,
): Promise<{ kind: 'done' } | { kind: 'retry'; reason: string; detail: string | null }> {
  const client = await prisma.client.findUnique({
    where: { id: m.clientId },
    select: { deletedAt: true },
  });
  if (!client || client.deletedAt) {
    await failMessage(m, 'CLIENT_DELETED', null);
    return { kind: 'done' };
  }
  const account = m.channelAccountId ? await loadAccount(m.channelAccountId) : null;
  const adapter = account ? getAdapter(account.channel) : null;
  if (!account || !account.isActive || !adapter) {
    await failMessage(m, 'CHANNEL_DISCONNECTED', null);
    return { kind: 'done' };
  }
  const caps = adapter.capabilities(account);

  // 2.10.3: oyna qoidasi (profil bo'yicha).
  let humanAgent = false;
  const lastInbound = m.identityId
    ? await prisma.message.findFirst({
        where: { identityId: m.identityId, direction: 'IN' },
        orderBy: { occurredAt: 'desc' },
        include: { externalRefs: { select: { externalId: true } } },
      })
    : null;
  // --- 9-modul --- (9.6.6): oxirgi kiruvchi Instagram **izohi** bo'lsa 24/168 soat oynasi
  // qo'llanmaydi — izohga javob muddatini (7 kun) adapter o'zi tekshiradi.
  const lastIsIgComment =
    m.channel === 'INSTAGRAM' &&
    !!(lastInbound?.payload as { igComment?: unknown } | null | undefined)?.igComment;
  // Kanalga xos sabab (9.28): «24 soatlik muddat o'tgan».
  const windowDetail = (m.channel && WINDOW_DETAIL[m.channel]) || null;
  if (caps.replyWindow && !lastIsIgComment) {
    if (!lastInbound) {
      await failMessage(m, 'WINDOW_EXPIRED', windowDetail);
      return { kind: 'done' };
    }
    const age = Date.now() - lastInbound.occurredAt.getTime();
    const { hours, humanAgentHours } = caps.replyWindow;
    if (age >= hours * 3600_000) {
      if (humanAgentHours && age < humanAgentHours * 3600_000 && m.authorType === 'USER') {
        humanAgent = true;
      } else {
        await failMessage(m, 'WINDOW_EXPIRED', windowDetail);
        return { kind: 'done' };
      }
    }
  }

  const identity = m.identityId
    ? await prisma.clientIdentity.findUnique({ where: { id: m.identityId } })
    : null;
  const fileRow = m.fileId
    ? await prisma.file.findUnique({ where: { id: m.fileId }, select: fileSelect })
    : null;
  const payload = (m.payload ?? {}) as Record<string, unknown>;
  const replyRef = m.replyToId
    ? await prisma.messageExternalRef.findFirst({
        where: { messageId: m.replyToId, channelAccountId: account.id },
        orderBy: { part: 'asc' },
        select: { externalId: true },
      })
    : null;
  const req: OutboundSendRequest = {
    messageId: m.id,
    account,
    to: {
      ...(identity ? { identity: identityView(identity) } : {}),
      ...(m.address ? { address: m.address } : {}),
    },
    type: m.type,
    ...(m.text ? { text: m.text } : {}),
    ...(fileRow
      ? {
          file: { ...fileView(fileRow), open: async () => (await openFileStream(fileRow.id)).body },
        }
      : {}),
    ...(m.type === 'LOCATION'
      ? {
          location: {
            lat: Number(payload.lat),
            lng: Number(payload.lng),
            ...(typeof payload.label === 'string' ? { label: payload.label } : {}),
          },
        }
      : {}),
    ...(m.type === 'STICKER' && typeof payload.externalStickerId === 'string'
      ? { sticker: { externalStickerId: payload.externalStickerId } }
      : {}),
    ...(replyRef ? { replyToExternalId: replyRef.externalId } : {}),
    humanAgent,
    ...(lastInbound
      ? {
          lastInbound: {
            id: lastInbound.id,
            type: lastInbound.type,
            text: lastInbound.text,
            payload: (lastInbound.payload ?? {}) as Record<string, unknown>,
            occurredAt: lastInbound.occurredAt,
            externalIds: lastInbound.externalRefs.map((r) => r.externalId),
          },
        }
      : {}),
    authorType: m.authorType,
  };

  let warnings: string[] = [];
  if (adapter.preflight) {
    const pf = adapter.preflight(req);
    if (!pf.ok) {
      await failMessage(m, pf.reason, pf.detail ?? null);
      return { kind: 'done' };
    }
    warnings = pf.warnings;
  }

  await prisma.message.update({ where: { id: m.id }, data: { attempts: { increment: 1 } } });
  // --- 6-modul --- (6.4.9): `INTEGRATIONS_MODE=sandbox` — provayderga bormaydi, `SENT` va
  // `payload.sandbox = true` («Maketda yuborildi»). Tekshiruv bitta joyda — yuborish chegarasida.
  if (integrationsMode() === 'sandbox' && !adapter.sandboxSafe) {
    const payload = (m.payload ?? {}) as Record<string, unknown>;
    // --- 9-modul --- (9.2.7): `SandboxOutbox` yozuvi va `sandbox:{uuid}` tashqi ID.
    const sandboxId = sandboxOutboundHook.record
      ? await sandboxOutboundHook.record(req).catch(() => null)
      : null;
    await markSent(
      { ...m, payload: { ...payload, sandbox: true } },
      {
        ok: true,
        externalIds: sandboxId ? [sandboxId] : [],
        status: 'SENT',
      },
      warnings,
      true,
    );
    return { kind: 'done' };
  }
  const r = await withTimeout(adapter.send(req), outboundConfig.sendTimeoutMs);
  if (r.ok) {
    await markSent(m, r, [...warnings, ...(r.warnings ?? [])]);
    return { kind: 'done' };
  }
  if (r.ambiguous) {
    // 2.3.5: kanal qabul qilganmi — noma'lum. Avtomatik qayta yuborilmaydi.
    await failMessage(m, 'UNCONFIRMED', r.detail ?? r.reason);
    return { kind: 'done' };
  }
  if (!r.retryable) {
    await failMessage(m, r.reason, r.detail ?? null);
    return { kind: 'done' };
  }
  await prisma.message.update({
    where: { id: m.id },
    data: { failReason: r.reason, failDetail: r.detail?.slice(0, 500) ?? null },
  });
  return { kind: 'retry', reason: r.reason, detail: r.detail ?? null };
}

const lockKey = (clientId: string) => `lock:outbound:${clientId}`;

/** Worker protsessori. */
export async function processOutbound(job: Job<OutboundJobData>, token?: string): Promise<unknown> {
  const { batchId, clientId } = job.data;
  const me = `${job.id}:${job.attemptsMade}`;
  const got = await redis.set(lockKey(clientId), me, 'PX', outboundConfig.lockTtlMs, 'NX');
  if (!got) {
    // Band: 500 ms kechiktiriladi, bu urinish hisoblanmaydi.
    await job.moveToDelayed(Date.now() + outboundConfig.busyDelayMs, token);
    throw new DelayedError();
  }
  try {
    const messages = await prisma.message.findMany({
      where: { batchId, status: 'QUEUED', direction: 'OUT' },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
    });
    const isLast = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    let sent = 0;
    for (const [i, m] of messages.entries()) {
      const r = await sendOne(m);
      if (r.kind === 'done') {
        sent++;
        continue;
      }
      if (isLast) {
        // Urinishlar tugadi: qolganlar oxirgi sabab bilan `FAILED`.
        for (const rest of messages.slice(i)) {
          await failMessage(rest, r.reason, r.detail);
        }
        return { sent, failed: messages.length - i };
      }
      throw new RetryableSendError(r.reason);
    }
    return { sent };
  } finally {
    await redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      1,
      lockKey(clientId),
      me,
    );
  }
}

/**
 * Tiqilib qolganlarni tiklash (2.7.4): `stuckAfterMs` dan beri `QUEUED` va navbatda ishi yo'q
 * (yoki ishi tugagan) batch'lar qayta navbatga qo'yiladi. Masalan Redis qayta ishga tushganda.
 */
export async function requeueStuckOutbound(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - outboundConfig.stuckAfterMs);
  const rows = await prisma.$queryRaw<Array<{ batchId: string; clientId: string }>>`
    SELECT DISTINCT "batchId", "clientId" FROM "Message"
    WHERE status = 'QUEUED' AND "createdAt" < ${before} AND "batchId" IS NOT NULL
    LIMIT 500`;
  const queue = getQueue(QUEUES.outbound);
  let n = 0;
  for (const r of rows) {
    const jobId = await redis.hget(JOBS_HASH, r.batchId);
    const job = jobId ? await queue.getJob(jobId) : null;
    const state = job ? await job.getState() : 'missing';
    if (['waiting', 'active', 'delayed', 'prioritized', 'waiting-children'].includes(state))
      continue;
    await enqueueOutbound(r.batchId, r.clientId, { fresh: true });
    n++;
  }
  if (n) logger.warn({ requeued: n }, "tiqilib qolgan xabarlar qayta navbatga qo'yildi");
  return n;
}

/** Holat faqat oldinga (2.3.5). */
export function isForward(cur: string | null, next: 'DELIVERED' | 'READ' | 'SENT'): boolean {
  if (!cur || cur === 'FAILED') return false;
  return MESSAGE_STATUS_RANK[next] > MESSAGE_STATUS_RANK[cur as keyof typeof MESSAGE_STATUS_RANK];
}
