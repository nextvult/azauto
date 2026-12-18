import { createHash } from 'node:crypto';
import type { Job } from 'bullmq';
import {
  FILE_MESSAGE_TYPES,
  parseMessagePayload,
  type Channel,
  type FileKind,
  type MessageType,
} from '@azauto/shared';
import { domainEvents } from '../../lib/domainEvents.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { advisoryLock, withTx, type Tx } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { addAddress } from '../clients/clients.service.js';
import { ingestLead } from '../deals/ingest.service.js';
import {
  completePendingFile,
  createPendingFile,
  failPendingFile,
  generatePreview,
} from '../files/files.service.js';
import {
  appendMessage,
  lockClient,
  previewOf,
  syncLastMessagePreview,
  syncLastMessageStatus,
} from './append.js';
import { getAdapter, loadAccount, type InboundEvent, type RemoteMediaRef } from './channels.js';
import { emitMessageUpdated, later } from './conv.events.js';
import { failMessage, isForward } from './outbound.js';
import { conversationChanged, messagesCreated } from './realtime.js';
import { markConversationReplied } from './replied.js';

/** Kiruvchi oqim (2.10.4): `processInboundEvent` va `inbound`, `media` navbatlari. */

type Opts = { tx?: Tx };

export const inboundConfig = {
  /** Echo 5 s kechiktiriladi: CRM'ning o'z yuborishi `externalId`ni yozib ulguradi. */
  echoDelayMs: 5_000,
  /** Kiruvchi media: 6 urinish, kechikish 1,5 s dan 9 s gacha (2.11.5). */
  mediaDelaysMs: [1_500, 3_000, 4_500, 6_000, 9_000],
  mediaAttempts: 6,
};

export interface InboundResult {
  messageId?: string;
  clientId?: string;
  dealId?: string | null;
  isNewClient?: boolean;
  isNewDeal?: boolean;
  duplicate: boolean;
}

/** `albumId` → deterministik uuid v5 (`batchId`). */
export function uuidV5(name: string): string {
  const h = createHash('sha1').update('azauto:album:').update(name).digest();
  h[6] = (h[6]! & 0x0f) | 0x50;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

const kindOfType = (t: MessageType): FileKind =>
  (FILE_MESSAGE_TYPES as readonly string[]).includes(t) ? (t as FileKind) : 'FILE';

async function refOf(tx: Tx, accountId: string, externalId: string) {
  return tx.messageExternalRef.findUnique({
    where: { channelAccountId_externalId: { channelAccountId: accountId, externalId } },
    select: { messageId: true },
  });
}

interface MediaJobData {
  fileId: string;
  accountId: string;
  messageId: string;
  ref: RemoteMediaRef;
}

/**
 * `processInboundEvent` (S.3.3). Har hodisa alohida tranzaksiyada (9-modul inbound worker'i
 * yoki TEST simulyatsiyasi chaqiradi).
 */
export async function processInboundEvent(
  accountId: string,
  event: InboundEvent,
  opts: Opts = {},
): Promise<InboundResult> {
  return withTx(opts.tx, async (tx) => {
    const account = await loadAccount(accountId, tx);
    if (!account || !account.isActive) {
      throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND', { details: { accountId } });
    }
    await tx.channelAccount.update({ where: { id: accountId }, data: { lastEventAt: new Date() } });
    switch (event.kind) {
      case 'message': {
        // --- 9-modul --- (9.6.4): Instagram izohidan kelgan lid «Instagram izoh» manbasiga.
        const commentLs = account.config.commentLeadSourceId;
        const lsId =
          event.payload?.igComment && typeof commentLs === 'string'
            ? commentLs
            : account.leadSourceId;
        return inboundMessage(tx, account.id, account.channel, lsId, event);
      }
      case 'status':
        return applyStatus(tx, accountId, event);
      case 'readUpTo':
        return applyReadUpTo(tx, accountId, account.channel, event);
      case 'edited':
      case 'deleted':
        return applyEditDelete(tx, accountId, event);
    }
  });
}

async function inboundMessage(
  tx: Tx,
  accountId: string,
  channel: Channel,
  leadSourceId: string | null,
  ev: Extract<InboundEvent, { kind: 'message' }>,
): Promise<InboundResult> {
  // 1. Takror (parallel bir xil hodisa ham — qulf ostida).
  await advisoryLock(tx, `msgref:${accountId}:${ev.externalId}`);
  const dup = await refOf(tx, accountId, ev.externalId);
  if (dup) return { duplicate: true, messageId: dup.messageId };

  // 2. Echo: CRM o'zi yuborgan bo'lsa tashlanadi; aks holda telefondan yozilgan.
  const isEcho = !!ev.echo || !!ev.platformAuto;
  if (ev.echo?.crmMessageId) {
    const own = await tx.message.findUnique({
      where: { id: ev.echo.crmMessageId },
      select: { id: true },
    });
    if (own) {
      await tx.messageExternalRef.createMany({
        data: [{ messageId: own.id, channelAccountId: accountId, externalId: ev.externalId }],
        skipDuplicates: true,
      });
      return { duplicate: true, messageId: own.id };
    }
  }

  // 3. Mijoz va murojaat (1-modul).
  if (!leadSourceId) {
    throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND', {
      details: { accountId, reason: 'NO_LEAD_SOURCE' },
    });
  }
  const ls = await tx.leadSource.findUniqueOrThrow({ where: { id: leadSourceId } });
  const phones = [...(ev.phones ?? []), ...(ev.from.phone ? [ev.from.phone] : [])];
  const ing = await ingestLead(
    {
      segment: ls.segment,
      leadSourceId: ls.id,
      channel,
      identity: {
        channel,
        accountId,
        externalId: ev.from.externalId,
        username: ev.from.username ?? null,
        displayName: ev.from.displayName ?? null,
        avatarUrl: ev.from.avatarUrl ?? null,
      },
      phones,
      name: ev.from.displayName ?? null,
      defaultOwnerId: ls.defaultOwnerId,
      targetStage: ls.targetStage === 'DEFAULT' ? null : ls.targetStage,
      inbound: !isEcho,
      sourceName: ls.name,
    },
    { tx },
  );
  const identity = await tx.clientIdentity.findUnique({
    where: {
      channel_accountId_externalId: { channel, accountId, externalId: ev.from.externalId },
    },
    select: { id: true },
  });

  // 4. Xabarni saqlash.
  let replyToId: string | null = null;
  if (ev.replyToExternalId) {
    const r = await refOf(tx, accountId, ev.replyToExternalId);
    if (r) {
      const same = await tx.message.findFirst({
        where: { id: r.messageId, clientId: ing.client.id },
        select: { id: true },
      });
      replyToId = same?.id ?? null;
    }
  }
  const raw: Record<string, unknown> = { ...(ev.payload ?? {}) };
  if (ev.type === 'LOCATION' && ev.location) Object.assign(raw, ev.location);
  if (ev.type === 'CONTACT' && ev.contact) Object.assign(raw, ev.contact);
  if (ev.platformAuto) raw.source = 'PLATFORM';
  const payload = parseMessagePayload(ev.type, raw);

  let fileId: string | null = null;
  const isFileType = (FILE_MESSAGE_TYPES as readonly string[]).includes(ev.type);
  if (isFileType && ev.media) {
    const f = await createPendingFile(
      {
        name: ev.media.name ?? `${ev.type.toLowerCase()}-${ev.externalId}`,
        ...(ev.media.mime ? { mime: ev.media.mime } : {}),
        purpose: 'INBOUND_MEDIA',
        kind: kindOfType(ev.type),
        clientId: ing.client.id,
      },
      { tx },
    );
    fileId = f.id;
  }
  const owner = ing.client.ownerId;
  const m = await appendMessage(tx, {
    clientId: ing.client.id,
    dealId: ing.deal?.id ?? null,
    segment: ing.client.segment,
    direction: isEcho ? 'OUT' : 'IN',
    type: ev.type,
    authorType: isEcho ? (ev.platformAuto ? 'AUTO' : 'EXTERNAL') : 'CLIENT',
    channel,
    channelAccountId: accountId,
    identityId: identity?.id ?? null,
    address: ev.from.username
      ? `@${ev.from.username}`
      : (ev.from.phone ?? ev.from.displayName ?? ev.from.externalId),
    text: ev.text ?? null,
    payload,
    fileId,
    replyToId,
    batchId: ev.albumId ? uuidV5(`${accountId}:${ev.albumId}`) : null,
    status: isEcho ? 'SENT' : null,
    ownerIdAtReceive: isEcho ? null : owner,
    occurredAt: ev.at,
    sentAt: isEcho ? ev.at : null,
  });
  await tx.messageExternalRef.create({
    data: { messageId: m.id, channelAccountId: accountId, externalId: ev.externalId },
  });
  if (fileId) {
    await tx.file.update({ where: { id: fileId }, data: { ownerType: 'Message', ownerId: m.id } });
    const data: MediaJobData = { fileId, accountId, messageId: m.id, ref: ev.media! };
    later(tx, () =>
      getQueue(QUEUES.media).add('fetch', data, {
        jobId: `media-${fileId}`,
        attempts: inboundConfig.mediaAttempts,
        backoff: { type: 'media' },
      }),
    );
  }

  const updated: string[] = [];
  if (!isEcho) {
    // 5. Lokatsiya → manzil (40 m va 8 ta qoidasi 1-modulda).
    if (ev.type === 'LOCATION' && ev.location) {
      await addAddress(
        ing.client.id,
        { lat: ev.location.lat, lng: ev.location.lng, label: ev.location.label ?? null },
        { tx },
      );
    }
    // 6. Shu profilga oldin ketgan xabarlar o'qildi.
    if (identity) {
      const rows = await tx.message.findMany({
        where: {
          identityId: identity.id,
          direction: 'OUT',
          status: { in: ['SENT', 'DELIVERED'] },
          occurredAt: { lt: ev.at },
        },
        select: { id: true },
      });
      if (rows.length) {
        await tx.message.updateMany({
          where: { id: { in: rows.map((r) => r.id) } },
          data: { status: 'READ', readAt: ev.at },
        });
        for (const r of rows) {
          updated.push(r.id);
          await syncLastMessageStatus(tx, ing.client.id, r.id, 'READ');
        }
      }
    }
  } else {
    // Telefondan yozilgan javob: «javob berildi» (2.7.5). Platforma avtojavobi — yo'q.
    if (!ev.platformAuto) {
      await markConversationReplied(
        { clientId: ing.client.id, userId: null, via: 'MESSAGE', at: ev.at },
        { tx },
      );
    }
    await domainEvents.emit(
      'message.sent',
      {
        messageId: m.id,
        clientId: ing.client.id,
        dealId: ing.deal?.id ?? null,
        segment: ing.client.segment,
        authorType: m.authorType,
        userId: null,
        channel,
        accountId,
        purpose: null,
        at: ev.at.toISOString(),
      },
      { tx },
    );
  }

  // 7. Commit'dan keyin hodisalar.
  if (!isEcho && ev.type !== 'CALL') {
    await domainEvents.emit(
      'message.received',
      {
        messageId: m.id,
        clientId: ing.client.id,
        dealId: ing.deal?.id ?? null,
        segment: ing.client.segment,
        channel,
        accountId,
        identityId: identity?.id ?? null,
        type: ev.type,
        kind: payload.igComment ? 'COMMENT' : channel === 'FORM' ? 'FORM' : 'MESSAGE',
        textPreview: previewOf({ text: ev.text ?? null, type: ev.type, payload }),
        occurredAt: ev.at.toISOString(),
        ownerIdAtReceive: owner,
        isNewClient: ing.isNewClient,
        isNewDeal: ing.isNewDeal,
      },
      { tx },
    );
  }
  messagesCreated(tx, [m.id]);
  for (const id of updated) await emitMessageUpdated(tx, id, { status: 'READ', readAt: ev.at });
  conversationChanged(tx, ing.client.id);
  return {
    messageId: m.id,
    clientId: ing.client.id,
    dealId: ing.deal?.id ?? null,
    isNewClient: ing.isNewClient,
    isNewDeal: ing.isNewDeal,
    duplicate: false,
  };
}

/** `status` hodisasi: holat faqat oldinga; `FAILED` faqat `SENT`/`DELIVERED` dan keyin. */
async function applyStatus(
  tx: Tx,
  accountId: string,
  ev: Extract<InboundEvent, { kind: 'status' }>,
): Promise<InboundResult> {
  const ref = await refOf(tx, accountId, ev.externalId);
  if (!ref) return { duplicate: false };
  const head = await tx.message.findUnique({
    where: { id: ref.messageId },
    select: { clientId: true },
  });
  if (!head) return { duplicate: false, messageId: ref.messageId };
  // Avval qulf, keyin o'qish: holat tekshiruvi eskirgan qatorga tayanmasin.
  await lockClient(tx, head.clientId);
  const m = await tx.message.findUnique({ where: { id: ref.messageId } });
  if (!m || m.direction !== 'OUT') return { duplicate: false, messageId: ref.messageId };
  if (ev.status === 'FAILED') {
    if (m.status !== 'SENT' && m.status !== 'DELIVERED')
      return { duplicate: true, messageId: m.id };
    // Kanal keyinroq rad etdi: QUEUED orqali emas, to'g'ridan-to'g'ri FAILED.
    await tx.message.update({ where: { id: m.id }, data: { status: 'QUEUED' } });
    await failMessage(m, ev.reason ?? 'PROVIDER_ERROR', ev.detail ?? null, tx);
    return { duplicate: false, messageId: m.id, clientId: m.clientId };
  }
  if (!isForward(m.status, ev.status)) return { duplicate: true, messageId: m.id };
  await tx.message.update({
    where: { id: m.id },
    data: {
      status: ev.status,
      ...(ev.status === 'DELIVERED' ? { deliveredAt: ev.at } : { readAt: ev.at }),
    },
  });
  await syncLastMessageStatus(tx, m.clientId, m.id, ev.status);
  await emitMessageUpdated(tx, m.id, {
    status: ev.status,
    ...(ev.status === 'DELIVERED' ? { deliveredAt: ev.at } : { readAt: ev.at }),
  });
  conversationChanged(tx, m.clientId);
  return { duplicate: false, messageId: m.id, clientId: m.clientId };
}

/** `readUpTo`: shu profildagi `at`gacha bo'lgan `OUT` xabarlar `READ`. */
async function applyReadUpTo(
  tx: Tx,
  accountId: string,
  channel: Channel,
  ev: Extract<InboundEvent, { kind: 'readUpTo' }>,
): Promise<InboundResult> {
  const identity = await tx.clientIdentity.findUnique({
    where: { channel_accountId_externalId: { channel, accountId, externalId: ev.from.externalId } },
    select: { id: true, clientId: true },
  });
  if (!identity) return { duplicate: false };
  await lockClient(tx, identity.clientId);
  const rows = await tx.message.findMany({
    where: {
      identityId: identity.id,
      direction: 'OUT',
      status: { in: ['SENT', 'DELIVERED'] },
      occurredAt: { lte: ev.at },
    },
    select: { id: true },
  });
  if (rows.length) {
    await tx.message.updateMany({
      where: { id: { in: rows.map((r) => r.id) } },
      data: { status: 'READ', readAt: ev.at },
    });
    for (const r of rows) {
      await syncLastMessageStatus(tx, identity.clientId, r.id, 'READ');
      await emitMessageUpdated(tx, r.id, { status: 'READ', readAt: ev.at });
    }
    conversationChanged(tx, identity.clientId);
  }
  return { duplicate: false, clientId: identity.clientId };
}

/** Mijoz tahriri va o'chirishi (2.3.6). */
async function applyEditDelete(
  tx: Tx,
  accountId: string,
  ev: Extract<InboundEvent, { kind: 'edited' | 'deleted' }>,
): Promise<InboundResult> {
  const ref = await refOf(tx, accountId, ev.externalId);
  if (!ref) return { duplicate: false };
  const head = await tx.message.findUnique({
    where: { id: ref.messageId },
    select: { clientId: true },
  });
  if (!head) return { duplicate: false, messageId: ref.messageId };
  // Avval qulf, keyin o'qish: holat tekshiruvi eskirgan qatorga tayanmasin.
  await lockClient(tx, head.clientId);
  const m = await tx.message.findUnique({ where: { id: ref.messageId } });
  if (!m || m.direction !== 'IN') return { duplicate: false, messageId: ref.messageId };
  if (ev.kind === 'edited') {
    await tx.message.update({
      where: { id: m.id },
      data: { originalText: m.originalText ?? m.text, text: ev.text, editedAt: ev.at },
    });
    await syncLastMessagePreview(
      tx,
      m.clientId,
      m.id,
      previewOf({ text: ev.text, type: m.type, payload: m.payload as Record<string, unknown> }),
    );
    await emitMessageUpdated(tx, m.id, { text: ev.text, editedAt: ev.at });
  } else {
    await tx.message.update({ where: { id: m.id }, data: { clientDeletedAt: ev.at } });
    const account = await loadAccount(accountId, tx);
    const hide =
      account && getAdapter(account.channel)?.capabilities(account).deletedContentPolicy === 'HIDE';
    if (hide) await syncLastMessagePreview(tx, m.clientId, m.id, '');
    await emitMessageUpdated(tx, m.id, {
      clientDeleted: true,
      ...(hide ? { text: null, file: null } : {}),
    });
  }
  conversationChanged(tx, m.clientId);
  return { duplicate: false, messageId: m.id, clientId: m.clientId };
}

// --- Navbatlar ---

export interface InboundJobData {
  accountId: string;
  /** Webhook tanasi (adapter `parseWebhook` qiladi) yoki bitta tayyor hodisa (kechiktirilgan echo). */
  raw?: unknown;
  event?: Record<string, unknown>;
}

const reviveEvent = (e: Record<string, unknown>) =>
  ({ ...e, at: new Date(e.at as string) }) as InboundEvent;

/** `inbound` navbati worker'i (2.10.4). */
export async function processInboundJob(job: Job<InboundJobData>) {
  const { accountId } = job.data;
  if (job.data.event) {
    return {
      results: [await processInboundEvent(accountId, reviveEvent(job.data.event))],
      deferred: [],
    };
  }
  const account = await loadAccount(accountId);
  const adapter = account ? getAdapter(account.channel) : null;
  if (!account || !adapter?.parseWebhook) {
    throw new AppError('CHANNEL_ADAPTER_MISSING', { details: { accountId } });
  }
  const events = await adapter.parseWebhook(
    { headers: {}, query: {}, body: job.data.raw },
    account,
  );
  const results: InboundResult[] = [];
  const deferred: string[] = [];
  for (const ev of events) {
    if (ev.kind === 'message' && (ev.echo || ev.platformAuto) && inboundConfig.echoDelayMs > 0) {
      const j = await getQueue(QUEUES.inbound).add(
        'echo',
        { accountId, event: { ...ev, at: ev.at.toISOString() } } satisfies InboundJobData,
        { delay: inboundConfig.echoDelayMs },
      );
      deferred.push(j.id!);
      continue;
    }
    results.push(await processInboundEvent(accountId, ev));
  }
  return { results, deferred };
}

/** `media` navbati (2.11.5): `fetchMedia` → saqlash → `READY` → `message.updated`. */
export async function processMediaJob(job: Job<MediaJobData | { fileId: string }>) {
  // Yuklangan rasm uchun 480 px WebP ko'rinish (2.11.3).
  if (job.name === 'preview') return { preview: await generatePreview(job.data.fileId) };
  const { fileId, accountId, messageId, ref } = job.data as MediaJobData;
  const isLast = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
  try {
    const account = await loadAccount(accountId);
    const adapter = account ? getAdapter(account.channel) : null;
    if (!account || !adapter?.fetchMedia) throw new Error("fetchMedia yo'q");
    const caps = adapter.capabilities(account);
    const r = await adapter.fetchMedia(ref, account);
    const f = await completePendingFile(fileId, r.stream, {
      ...(r.mime ? { mime: r.mime } : {}),
      ...(r.name ? { name: r.name } : {}),
      maxBytes: Math.max(caps.maxFileBytes, 100 * 1024 * 1024),
    });
    if (f.kind === 'IMAGE' || f.kind === 'STICKER') await generatePreview(fileId);
    await emitMessageUpdated(undefined, messageId, { file: { id: fileId, status: 'READY' } });
    return { status: 'READY' };
  } catch (err) {
    if (isLast) {
      await failPendingFile(fileId);
      await emitMessageUpdated(undefined, messageId, { file: { id: fileId, status: 'FAILED' } });
      logger.warn({ err, fileId }, 'kiruvchi media yuklanmadi');
      return { status: 'FAILED' };
    }
    throw err;
  }
}

export function mediaBackoff(attemptsMade: number): number {
  const d = inboundConfig.mediaDelaysMs;
  return d[Math.min(attemptsMade - 1, d.length - 1)] ?? 1500;
}
