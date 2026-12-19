import { randomUUID } from 'node:crypto';
import {
  parseMessagePayload,
  ROLE_PERMISSIONS,
  type Channel,
  type ForwardMessageBody,
  type MessageType,
  type Segment,
  type SendMessageBody,
  type TargetRef,
} from '@azauto/shared';
import { isUserActor, type Actor, type ServiceActor } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation, prisma, transaction, withTx, type Tx } from '../../lib/prisma.js';
import { claimOnFirstReply } from '../deals/ingest.service.js';
import { cloneFileForClient, fileSelect, type FileRow } from '../files/files.service.js';
import { getBasicUsers } from '../users/users.service.js';
import { appendMessage, type MessageRow } from './append.js';
import {
  accountServes,
  getAdapter,
  loadAccounts,
  writableCaps,
  type ChannelCapabilities,
} from './channels.js';
import { emitMessageUpdated, later } from './conv.events.js';
import { canSeeAdminNotes, toMessageDtos, type Viewer } from './dto.js';
import {
  linkInterventionMessage,
  reasonRequiredError,
  recordIntervention,
} from './interventions.service.js';
import { enqueueOutbound } from './outbound.js';
import { conversationChanged, messagesCreated } from './realtime.js';
import {
  lastInboundByIdentity,
  listTargets,
  resolveTarget,
  type ResolvedTarget,
} from './targets.js';

/** Xabar yuborish (2.7): xodim, tizim, AI va avtoxabarlar. */

type Opts = { tx?: Tx };

const ACTIVE = ['UNSORTED', 'OPEN', 'SPAM'] as const;

async function lockClientRow(tx: Tx, clientId: string, segment?: Segment) {
  await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
  const c = await tx.client.findFirst({
    where: { id: clientId, deletedAt: null, ...(segment ? { segment } : {}) },
    select: { id: true, segment: true, ownerId: true, isBlocked: true, name: true },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  return c;
}

const ownerTaken = async (ownerId: string) =>
  new AppError('MESSAGE_CLIENT_TAKEN', {
    details: { ownerId, ownerName: (await getBasicUsers([ownerId]))[0]?.name ?? null },
  });

/** Kanal mazmunni qabul qiladimi (2.7.2, 3-qadam). */
function checkContent(
  caps: ChannelCapabilities,
  c: { text: string; files: FileRow[]; location: boolean; sticker: boolean },
) {
  const unsupported = (reason: string, extra: Record<string, unknown> = {}) =>
    new AppError('MESSAGE_CONTENT_UNSUPPORTED', { details: { reason, ...extra } });
  if (c.location && !caps.supports.location) throw unsupported('LOCATION');
  if (c.sticker && !caps.supports.sticker) throw unsupported('STICKER');
  for (const f of c.files) {
    if (Number(f.sizeBytes) > caps.maxFileBytes) {
      throw unsupported('FILE_TOO_LARGE', { fileId: f.id, max: caps.maxFileBytes });
    }
    const k = f.kind;
    const ok =
      (k === 'IMAGE' && caps.supports.image) ||
      (k === 'VIDEO' && caps.supports.video) ||
      (k === 'AUDIO' && caps.supports.audio) ||
      (k === 'STICKER' && caps.supports.sticker) ||
      (k === 'FILE' && caps.supports.file) ||
      (k === 'VOICE' && caps.supports.voice);
    if (!ok) throw unsupported(k === 'VOICE' ? 'VOICE_FORMAT' : 'FILE', { fileId: f.id, kind: k });
    if (k === 'VOICE' && !caps.voiceMimeTypes.includes(f.mime)) {
      throw unsupported('VOICE_FORMAT', { fileId: f.id, mime: f.mime });
    }
  }
  if (c.text.length > caps.maxTextLength && !caps.splitLongText) {
    throw new AppError('MESSAGE_TEXT_TOO_LONG', { details: { max: caps.maxTextLength } });
  }
}

/** Yuboriladigan fayllar: tayyor, o'chirilmagan, shu xodim yuklagan yoki shu mijozniki. */
async function loadFiles(tx: Tx, ids: string[], clientId: string, userId: string | null) {
  if (!ids.length) return [];
  const rows = await tx.file.findMany({ where: { id: { in: ids } }, select: fileSelect });
  const map = new Map(rows.map((f) => [f.id, f]));
  return ids.map((id) => {
    const f = map.get(id);
    if (
      !f ||
      f.deletedAt ||
      (f.clientId && f.clientId !== clientId) ||
      (!f.clientId && userId && f.uploadedById !== userId)
    ) {
      throw new AppError('FILE_NOT_FOUND', { details: { fileId: id } });
    }
    if (f.status !== 'READY') throw new AppError('FILE_NOT_READY', { details: { fileId: id } });
    return f;
  });
}

const typeOfFile = (f: FileRow): MessageType =>
  f.kind === 'IMAGE'
    ? 'IMAGE'
    : f.kind === 'VIDEO'
      ? 'VIDEO'
      : f.kind === 'AUDIO'
        ? 'AUDIO'
        : f.kind === 'VOICE'
          ? 'VOICE'
          : f.kind === 'STICKER'
            ? 'STICKER'
            : 'FILE';

interface Part {
  type: MessageType;
  text: string | null;
  fileId: string | null;
  payload: Record<string, unknown>;
}

/** 2.7.1: har fayl alohida xabar; matn sig'sa birinchi faylning sarlavhasi, aks holda oldin. */
function splitParts(
  caps: ChannelCapabilities | null,
  input: {
    text: string;
    files: FileRow[];
    location?: { lat: number; lng: number; label?: string | undefined } | undefined;
    sticker?: { fileId?: string; externalStickerId?: string } | undefined;
    stickerFile?: FileRow | undefined;
  },
): Part[] {
  const parts: Part[] = [];
  const text = input.text;
  const files = input.files;
  const captionFits =
    !!caps &&
    caps.supports.caption &&
    files.length > 0 &&
    text.length > 0 &&
    text.length <= (caps.captionMaxLength ?? caps.maxTextLength);
  if (text && !captionFits) parts.push({ type: 'TEXT', text, fileId: null, payload: {} });
  files.forEach((f, i) =>
    parts.push({
      type: typeOfFile(f),
      text: captionFits && i === 0 ? text : null,
      fileId: f.id,
      payload: f.kind === 'IMAGE' && f.width ? { width: f.width, height: f.height } : {},
    }),
  );
  if (input.location) {
    parts.push({
      type: 'LOCATION',
      text: null,
      fileId: null,
      payload: parseMessagePayload('LOCATION', input.location),
    });
  }
  if (input.sticker) {
    parts.push({
      type: 'STICKER',
      text: null,
      fileId: input.stickerFile?.id ?? null,
      payload: input.sticker.externalStickerId
        ? { externalStickerId: input.sticker.externalStickerId }
        : {},
    });
  }
  return parts;
}

const idemKeys = (base: string, n: number) =>
  Array.from({ length: n }, (_, i) => (i === 0 ? base : `${base}:${i}`));

async function existingByKey(db: Tx | typeof prisma, base: string) {
  return db.message.findMany({
    where: { idempotencyKey: { in: idemKeys(base, 13) } },
    orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
  });
}

export interface UserSendInput {
  text?: string | undefined;
  fileIds?: string[] | undefined;
  location?: { lat: number; lng: number; label?: string | undefined } | undefined;
  sticker?: { accountId: string; externalStickerId: string } | { fileId: string } | undefined;
  replyToId?: string | undefined;
  target?: TargetRef | 'DEFAULT' | undefined;
  /** `undefined` — tekshirilmaydi (servis chaqiruvi); `null` — frontend mas'ulsiz deb ko'rgan. */
  expectedOwnerId?: string | null | undefined;
  interventionReason?: { code: string; comment?: string | undefined } | undefined;
  templateId?: string | undefined;
  forwardedFromId?: string | undefined;
  forwardFileIds?: string[];
}

/**
 * Xodim xabari (2.7.2, 1–7-qadamlar) bitta tranzaksiyada. Commit'dan keyin navbat va socket.
 */
async function sendAsUserTx(
  tx: Tx,
  actor: Actor,
  clientId: string,
  input: UserSendInput,
  idemBase: string,
): Promise<{ created: boolean; rows: MessageRow[] }> {
  // 1. Mijoz (qulf bilan: parallel yozuvchilar ketma-ket bo'ladi).
  const client = await lockClientRow(tx, clientId, actor.segment);
  // 2. Idempotentlik.
  const dup = await existingByKey(tx, idemBase);
  if (dup.length) return { created: false, rows: dup };

  const text = (input.text ?? '').trim();
  const files = input.forwardFileIds
    ? await tx.file.findMany({ where: { id: { in: input.forwardFileIds } }, select: fileSelect })
    : await loadFiles(tx, input.fileIds ?? [], clientId, actor.userId);
  const stickerFile =
    input.sticker && 'fileId' in input.sticker
      ? (await loadFiles(tx, [input.sticker.fileId], clientId, actor.userId))[0]
      : undefined;
  if (!text && !files.length && !input.location && !input.sticker)
    throw new AppError('MESSAGE_EMPTY');

  // 3. Maqsad va mazmun.
  const target = await resolveTarget(client, input.target, tx);
  if (
    input.sticker &&
    'accountId' in input.sticker &&
    input.sticker.accountId !== target.account.id
  ) {
    throw new AppError('MESSAGE_TARGET_INVALID', { details: { sticker: 'ACCOUNT_MISMATCH' } });
  }
  checkContent(target.caps, {
    text,
    files: stickerFile ? [...files, stickerFile] : files,
    location: !!input.location,
    sticker: !!input.sticker,
  });
  if (input.replyToId) await assertReplyTarget(tx, actor, clientId, input.replyToId);

  // 4. Eskirgan nusxa himoyasi.
  const current = client.ownerId;
  if (
    input.expectedOwnerId !== undefined &&
    current &&
    current !== actor.userId &&
    current !== input.expectedOwnerId
  ) {
    throw await ownerTaken(current);
  }

  // 5. Birinchi javob (1.9.3).
  let deal = await tx.deal.findFirst({
    where: { clientId, status: { in: [...ACTIVE] } },
    select: { id: true, status: true },
  });
  if (!current || (current === actor.userId && deal?.status === 'UNSORTED')) {
    const r = await claimOnFirstReply(clientId, actor.userId, { tx });
    if (r.result === 'TAKEN') {
      throw new AppError('MESSAGE_CLIENT_TAKEN', {
        details: { ownerId: r.ownerId, ownerName: r.ownerName },
      });
    }
    deal = await tx.deal.findFirst({
      where: { clientId, status: { in: [...ACTIVE] } },
      select: { id: true, status: true },
    });
  }

  // 6. Boshqa mas'ulning mijozi: sabab qoidasi (2.8).
  let ownerIdAtSend: string | null = null;
  let interventionId: string | null = null;
  if (current && current !== actor.userId) {
    ownerIdAtSend = current;
    // Admin va optom (sozlama) uchun `null`: jurnalga yozilmaydi, lekin `ownerIdAtSend` qoladi.
    const iv = await recordIntervention(
      { actor, clientId, kind: 'MESSAGE', reason: input.interventionReason },
      { tx },
    );
    interventionId = iv?.id ?? null;
  }

  // 7. Xabarlar (`QUEUED`).
  const parts = splitParts(target.caps, {
    text,
    files,
    location: input.location,
    sticker:
      input.sticker && 'accountId' in input.sticker
        ? { externalStickerId: input.sticker.externalStickerId }
        : input.sticker
          ? { fileId: input.sticker.fileId }
          : undefined,
    stickerFile,
  });
  const batchId = randomUUID();
  const keys = idemKeys(idemBase, parts.length);
  const now = Date.now();
  const rows: MessageRow[] = [];
  for (const [i, p] of parts.entries()) {
    const fileId =
      input.forwardFileIds && p.fileId
        ? (await cloneFileForClient(p.fileId, clientId, tx)).id
        : p.fileId;
    const m = await appendMessage(tx, {
      clientId,
      dealId: deal?.id ?? null,
      segment: client.segment,
      direction: 'OUT',
      type: p.type,
      authorType: 'USER',
      userId: actor.userId,
      channel: target.channel,
      channelAccountId: target.account.id,
      identityId: target.identity?.id ?? null,
      address: target.address,
      text: p.text,
      payload: p.payload,
      fileId,
      replyToId: i === 0 ? (input.replyToId ?? null) : null,
      forwardedFromId: input.forwardedFromId ?? null,
      batchId,
      status: 'QUEUED',
      idempotencyKey: keys[i]!,
      templateId: input.templateId ?? null,
      interventionId,
      ownerIdAtSend,
      occurredAt: new Date(now + i),
    });
    if (fileId) {
      await tx.file.update({
        where: { id: fileId },
        data: { ownerType: 'Message', ownerId: m.id, clientId },
      });
    }
    rows.push(m);
  }
  if (interventionId && rows[0]) {
    await linkInterventionMessage(tx, interventionId, rows[0].id, text || null);
  }
  // 2.13.3: qoralama yuborish tranzaksiyasida o'chiriladi.
  await tx.messageDraft.deleteMany({ where: { userId: actor.userId, clientId } });

  // 8. Commit'dan keyin: navbat va socket.
  later(tx, () => enqueueOutbound(batchId, clientId));
  messagesCreated(
    tx,
    rows.map((r) => r.id),
  );
  conversationChanged(tx, clientId);
  return { created: true, rows };
}

/** Izohlar (2.9): mijozga ketmaydi, egalik/sabab/`needsReply` yo'q. */
async function saveNoteTx(
  tx: Tx,
  actor: Actor,
  clientId: string,
  body: SendMessageBody,
  idemBase: string,
): Promise<{ created: boolean; rows: MessageRow[] }> {
  const isAdmin = body.mode === 'ADMIN_NOTE';
  const client = await lockClientRow(tx, clientId, actor.segment);
  const dup = await existingByKey(tx, idemBase);
  if (dup.length) return { created: false, rows: dup };
  const text = (body.text ?? '').trim();
  const files = await loadFiles(tx, body.fileIds ?? [], clientId, actor.userId);
  if (!text && !files.length) throw new AppError('MESSAGE_EMPTY');

  // 2.9.3: belgilanganlar faol va CRM rolida; admin izohida — faqat ruxsati borlar.
  const mentions = [...new Set(body.mentions ?? [])].filter((id) => id !== actor.userId);
  if (mentions.length) {
    const users = await getBasicUsers(mentions, tx);
    const valid = users.filter(
      (u) =>
        u.isActive &&
        ROLE_PERMISSIONS[u.role].size > 0 &&
        (!isAdmin || ROLE_PERMISSIONS[u.role].has('messages.adminNotes')),
    );
    const deleted = await tx.user.findMany({
      where: { id: { in: mentions }, deletedAt: { not: null } },
      select: { id: true },
    });
    if (valid.length !== mentions.length || deleted.length) {
      const ok = new Set(valid.map((u) => u.id));
      throw new AppError('MESSAGE_MENTION_INVALID', {
        details: {
          userIds: mentions.filter((id) => !ok.has(id) || deleted.some((d) => d.id === id)),
        },
      });
    }
  }
  const deal = await tx.deal.findFirst({
    where: { clientId, status: { in: [...ACTIVE] } },
    select: { id: true },
  });
  if (body.replyToId) await assertReplyTarget(tx, actor, clientId, body.replyToId);
  const type = isAdmin ? 'ADMIN_NOTE' : 'NOTE';
  const parts: Array<{ text: string | null; fileId: string | null }> = files.length
    ? files.map((f, i) => ({ text: i === 0 ? text || null : null, fileId: f.id }))
    : [{ text, fileId: null }];
  const batchId = parts.length > 1 ? randomUUID() : null;
  const keys = idemKeys(idemBase, parts.length);
  const now = Date.now();
  const rows: MessageRow[] = [];
  for (const [i, p] of parts.entries()) {
    const m = await appendMessage(tx, {
      clientId,
      dealId: deal?.id ?? null,
      segment: client.segment,
      direction: 'INTERNAL',
      type,
      authorType: 'USER',
      userId: actor.userId,
      text: p.text,
      fileId: p.fileId,
      batchId,
      mentions: i === 0 ? mentions : [],
      idempotencyKey: keys[i]!,
      replyToId: i === 0 ? (body.replyToId ?? null) : null,
      occurredAt: new Date(now + i),
    });
    if (p.fileId) {
      await tx.file.update({
        where: { id: p.fileId },
        data: { ownerType: 'Message', ownerId: m.id, clientId },
      });
    }
    rows.push(m);
  }
  await tx.messageDraft.deleteMany({ where: { userId: actor.userId, clientId } });
  await domainEvents.emit(
    'message.note_created',
    { messageId: rows[0]!.id, clientId, authorId: actor.userId, mentions, isAdminNote: isAdmin },
    { tx },
  );
  messagesCreated(
    tx,
    rows.map((r) => r.id),
  );
  return { created: true, rows };
}

/**
 * Javob qilinadigan xabar shu mijozniki bo'lishi shart (2.7.1). Admin izohiga (`ADMIN_NOTE`)
 * `messages.adminNotes` ruxsatisiz javob qilib bo'lmaydi: aks holda `replyTo.text` orqali izoh
 * matni ko'rinib qolardi.
 */
async function assertReplyTarget(tx: Tx, actor: Actor, clientId: string, replyToId: string) {
  const r = await tx.message.findFirst({
    where: { id: replyToId, clientId },
    select: { type: true },
  });
  if (!r || (r.type === 'ADMIN_NOTE' && !canSeeAdminNotes(viewerOf(actor)))) {
    throw new AppError('MESSAGE_REPLY_INVALID');
  }
}

const viewerOf = (a: Actor): Viewer => ({
  userId: a.userId,
  sessionId: a.sessionId,
  permissions: a.permissions,
});

/** `POST /conversations/:clientId/messages` (2.7.1). */
export async function sendMessage(actor: Actor, clientId: string, body: SendMessageBody) {
  if (body.mode === 'ADMIN_NOTE' && !canSeeAdminNotes(viewerOf(actor))) {
    throw new AppError('FORBIDDEN', { details: { required: ['messages.adminNotes'] } });
  }
  const idemBase = `u:${actor.userId}:${body.clientMessageId}`;
  const run = (tx: Tx) =>
    body.mode === 'MESSAGE'
      ? sendAsUserTx(
          tx,
          actor,
          clientId,
          {
            text: body.text,
            fileIds: body.fileIds,
            location: body.location,
            sticker: body.sticker,
            replyToId: body.replyToId,
            target: body.target,
            expectedOwnerId: body.expectedOwnerId ?? null,
            interventionReason: body.interventionReason,
            templateId: body.templateId,
          },
          idemBase,
        )
      : saveNoteTx(tx, actor, clientId, body, idemBase);
  let r: { created: boolean; rows: MessageRow[] };
  try {
    r = await transaction(run, { timeout: 15_000 });
  } catch (err) {
    // Parallel bir xil `clientMessageId`: noyob indeks — mavjudi qaytadi.
    if (!isUniqueViolation(err)) throw err;
    r = { created: false, rows: await existingByKey(prisma, idemBase) };
    if (!r.rows.length) throw err;
  }
  return { created: r.created, messages: await toMessageDtos(r.rows, viewerOf(actor)) };
}

// --- Qayta yuborish va boshqa mijozga yuborish (2.7.6) ---

export async function resendMessage(
  actor: Actor,
  messageId: string,
  body: { interventionReason?: { code: string; comment?: string | undefined } | undefined } = {},
) {
  const r = await transaction(async (tx) => {
    const m = await tx.message.findUnique({ where: { id: messageId } });
    if (!m) throw new AppError('MESSAGE_NOT_FOUND');
    const client = await lockClientRow(tx, m.clientId, actor.segment);
    if (m.direction !== 'OUT' || m.status !== 'FAILED' || !m.batchId) {
      throw new AppError('MESSAGE_NOT_RESENDABLE', { details: { status: m.status } });
    }
    // 2.7.2 dagi 4–6-qadamlar qayta.
    const current = client.ownerId;
    const deal = await tx.deal.findFirst({
      where: { clientId: client.id, status: { in: [...ACTIVE] } },
      select: { status: true },
    });
    if (!current || (current === actor.userId && deal?.status === 'UNSORTED')) {
      const c = await claimOnFirstReply(client.id, actor.userId, { tx });
      if (c.result === 'TAKEN') {
        throw new AppError('MESSAGE_CLIENT_TAKEN', {
          details: { ownerId: c.ownerId, ownerName: c.ownerName },
        });
      }
    } else if (current !== actor.userId) {
      await recordIntervention(
        { actor, clientId: client.id, kind: 'MESSAGE', reason: body.interventionReason },
        { tx },
      );
    }
    const batchId = randomUUID();
    const updated = await tx.message.update({
      where: { id: m.id },
      data: {
        status: 'QUEUED',
        failReason: null,
        failDetail: null,
        failedAt: null,
        attempts: 0,
        batchId,
        ownerIdAtSend: current && current !== actor.userId ? current : m.ownerIdAtSend,
      },
    });
    await tx.$executeRaw`
      UPDATE "Conversation" SET "lastMessageStatus" = 'QUEUED', "updatedAt" = now()
      WHERE "clientId" = ${client.id}::uuid AND "lastMessageId" = ${m.id}::uuid`;
    later(tx, () => enqueueOutbound(batchId, client.id, { fresh: true }));
    await emitMessageUpdated(tx, m.id, { status: 'QUEUED', failReason: null });
    conversationChanged(tx, client.id);
    return updated;
  });
  return (await toMessageDtos([r], viewerOf(actor)))[0]!;
}

const FORWARDABLE: MessageType[] = [
  'TEXT',
  'IMAGE',
  'VIDEO',
  'AUDIO',
  'VOICE',
  'FILE',
  'STICKER',
  'LOCATION',
];

export async function forwardMessage(actor: Actor, messageId: string, body: ForwardMessageBody) {
  const src = await prisma.message.findFirst({
    where: { id: messageId, client: { segment: actor.segment, deletedAt: null } },
  });
  if (!src) throw new AppError('MESSAGE_NOT_FOUND');
  if (src.direction === 'INTERNAL' || !FORWARDABLE.includes(src.type)) {
    throw new AppError('MESSAGE_NOT_FORWARDABLE', { details: { type: src.type } });
  }
  const payload = (src.payload ?? {}) as Record<string, unknown>;
  const idemBase = `u:${actor.userId}:${body.clientMessageId}`;
  const r = await transaction(
    (tx) =>
      sendAsUserTx(
        tx,
        actor,
        body.toClientId,
        {
          text: src.text ?? undefined,
          ...(src.fileId && src.type !== 'STICKER' ? { forwardFileIds: [src.fileId] } : {}),
          ...(src.type === 'STICKER' && src.fileId ? { forwardFileIds: [src.fileId] } : {}),
          ...(src.type === 'LOCATION'
            ? {
                location: {
                  lat: Number(payload.lat),
                  lng: Number(payload.lng),
                  ...(typeof payload.label === 'string' ? { label: payload.label } : {}),
                },
              }
            : {}),
          target: body.target,
          expectedOwnerId: body.expectedOwnerId ?? null,
          interventionReason: body.interventionReason,
          forwardedFromId: src.id,
        },
        idemBase,
      ),
    { timeout: 15_000 },
  );
  return { created: r.created, messages: await toMessageDtos(r.rows, viewerOf(actor)) };
}

// --- Boshqa modullar uchun (S.3.3) ---

/**
 * `sendMessageAsUser` (2.7.7): xodim tugmani bosgan (masalan optom «Tayyor»). 2.7.2 qoidalari
 * to'liq qo'llanadi; xatolar natija sifatida qaytadi.
 */
export async function sendMessageAsUser(
  input: {
    actor: Actor;
    clientId: string;
    text: string;
    fileIds?: string[];
    target?: 'DEFAULT' | TargetRef;
    idempotencyKey: string;
  },
  opts: Opts = {},
): Promise<
  | { sent: true; messages: MessageRow[] }
  | { sent: false; reason: 'NO_TARGET' | 'CLIENT_TAKEN' | 'REASON_REQUIRED' }
> {
  try {
    const r = await withTx(opts.tx, (tx) =>
      sendAsUserTx(
        tx,
        input.actor,
        input.clientId,
        { text: input.text, fileIds: input.fileIds, target: input.target ?? 'DEFAULT' },
        `s:${input.idempotencyKey}`,
      ),
    );
    return { sent: true, messages: r.rows };
  } catch (err) {
    if (err instanceof AppError) {
      if (err.code === 'MESSAGE_CHANNEL_UNAVAILABLE' || err.code === 'MESSAGE_TARGET_INVALID')
        return { sent: false, reason: 'NO_TARGET' };
      if (err.code === 'MESSAGE_CLIENT_TAKEN') return { sent: false, reason: 'CLIENT_TAKEN' };
      if (err.code === 'MESSAGE_REASON_REQUIRED') return { sent: false, reason: 'REASON_REQUIRED' };
    }
    throw err;
  }
}

export type SystemSendTarget = TargetRef | 'DEFAULT' | { channel: 'SMS'; address: string };

export interface SendSystemMessageInput {
  clientId: string;
  authorType: 'AI' | 'AUTO' | 'SYSTEM';
  purpose: string;
  target?: SystemSendTarget;
  allowedChannels?: Channel[];
  windowSafetyHours?: number;
  text?: string;
  fileId?: string;
  payload?: Record<string, unknown>;
  idempotencyKey: string;
}

export type SendSystemResult =
  | { status: 'QUEUED'; message: MessageRow }
  | {
      status: 'SKIPPED';
      reason: 'CLIENT_BLOCKED' | 'CLIENT_DELETED' | 'NO_TARGET' | 'WINDOW_CLOSED';
    };

/** Tizim/AI/avtoxabar uchun maqsad: `DEFAULT` — oxirgi kiruvchi profil, bo'lmasa standart akkaunt. */
async function systemTarget(
  tx: Tx,
  client: { id: string; segment: Segment },
  t: SystemSendTarget | undefined,
  allowed: Channel[] | undefined,
): Promise<ResolvedTarget | null> {
  try {
    if (t && t !== 'DEFAULT' && !('accountId' in t)) {
      // Profilsiz telefon raqamiga SMS: shu segmentga mos standart SMS akkaunti.
      const accs = (await loadAccounts(tx, { channel: 'SMS' })).filter(
        (a) => accountServes(a, client.segment) && writableCaps(a),
      );
      const acc = accs.find((a) => a.isDefault) ?? accs[0];
      if (!acc) return null;
      return resolveTarget(client, { channel: 'SMS', accountId: acc.id, address: t.address }, tx);
    }
    if (t && t !== 'DEFAULT') return await resolveTarget(client, t, tx);
    return await resolveTarget(client, 'DEFAULT', tx, allowed ? { channels: allowed } : undefined);
  } catch (err) {
    if (
      err instanceof AppError &&
      (err.code === 'MESSAGE_CHANNEL_UNAVAILABLE' || err.code === 'MESSAGE_TARGET_INVALID')
    ) {
      return null;
    }
    throw err;
  }
}

/**
 * `sendSystemMessage` (2.7.7, S.3.3). Egalik, `claimOnFirstReply`, sabab va `needsReply`
 * tozalash yo'q. Bloklangan mijozga `AI`/`AUTO` yuborilmaydi. `HUMAN_AGENT` istisnosi yo'q.
 */
export async function sendSystemMessage(
  input: SendSystemMessageInput,
  opts: Opts = {},
): Promise<SendSystemResult> {
  const run = async (tx: Tx): Promise<SendSystemResult> => {
    const ex = await tx.message.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (ex) return { status: 'QUEUED', message: ex };
    await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${input.clientId}::uuid FOR NO KEY UPDATE`;
    const client = await tx.client.findUnique({
      where: { id: input.clientId },
      select: { id: true, segment: true, isBlocked: true, deletedAt: true },
    });
    if (!client || client.deletedAt) return { status: 'SKIPPED', reason: 'CLIENT_DELETED' };
    if (client.isBlocked && input.authorType !== 'SYSTEM')
      return { status: 'SKIPPED', reason: 'CLIENT_BLOCKED' };
    const target = await systemTarget(tx, client, input.target, input.allowedChannels);
    if (!target || (input.allowedChannels && !input.allowedChannels.includes(target.channel))) {
      return { status: 'SKIPPED', reason: 'NO_TARGET' };
    }
    // Zaxira (`windowSafetyHours`) berilsa oldindan tekshiriladi; aks holda yakuniy tekshiruv
    // worker'da (2.10.3) — oyna yopiq bo'lsa `FAILED WINDOW_EXPIRED`.
    if (target.caps.replyWindow && input.windowSafetyHours !== undefined) {
      const lastIn = target.identity
        ? ((await lastInboundByIdentity([target.identity.id], tx)).get(target.identity.id) ?? null)
        : null;
      const limitMs = (target.caps.replyWindow.hours - (input.windowSafetyHours ?? 0)) * 3600_000;
      if (!lastIn || Date.now() - lastIn.getTime() >= limitMs) {
        return { status: 'SKIPPED', reason: 'WINDOW_CLOSED' };
      }
    }
    const file = input.fileId
      ? await tx.file.findUnique({ where: { id: input.fileId }, select: fileSelect })
      : null;
    if (input.fileId && (!file || file.deletedAt)) throw new AppError('FILE_NOT_FOUND');
    const deal = await tx.deal.findFirst({
      where: { clientId: client.id, status: { in: [...ACTIVE] } },
      select: { id: true },
    });
    const type: MessageType = file ? typeOfFile(file) : 'TEXT';
    const batchId = randomUUID();
    const m = await appendMessage(tx, {
      clientId: client.id,
      dealId: deal?.id ?? null,
      segment: client.segment,
      direction: 'OUT',
      type,
      authorType: input.authorType,
      channel: target.channel,
      channelAccountId: target.account.id,
      identityId: target.identity?.id ?? null,
      address: target.address,
      text: input.text ?? null,
      payload: parseMessagePayload(type, input.payload ?? {}),
      fileId: file?.id ?? null,
      batchId,
      status: 'QUEUED',
      idempotencyKey: input.idempotencyKey,
      purpose: input.purpose,
      occurredAt: new Date(),
    });
    if (file) {
      await tx.file.update({
        where: { id: file.id },
        data: { ownerType: 'Message', ownerId: m.id, clientId: client.id },
      });
    }
    later(tx, () => enqueueOutbound(batchId, client.id));
    messagesCreated(tx, [m.id]);
    conversationChanged(tx, client.id);
    return { status: 'QUEUED', message: m };
  };
  if (opts.tx) return run(opts.tx);
  try {
    return await transaction(run);
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const m = await prisma.message.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (!m) throw err;
    return { status: 'QUEUED', message: m };
  }
}

/** `canSendToClient` (S.3.3): mijozga hozir yozish mumkinmi (maqsad, oyna, blok). */
export async function canSendToClient(
  clientId: string,
  o: { channels?: Channel[] } = {},
): Promise<{
  canSend: boolean;
  reason?: 'CLIENT_DELETED' | 'CLIENT_BLOCKED' | 'NO_TARGET' | 'WINDOW_CLOSED';
}> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { id: true, segment: true, isBlocked: true, deletedAt: true },
  });
  if (!client || client.deletedAt) return { canSend: false, reason: 'CLIENT_DELETED' };
  if (client.isBlocked) return { canSend: false, reason: 'CLIENT_BLOCKED' };
  const { targets } = await listTargets(client);
  const list = targets.filter((t) => !o.channels || o.channels.includes(t.channel));
  if (!list.length) return { canSend: false, reason: 'NO_TARGET' };
  if (list.every((t) => t.window.state === 'CLOSED'))
    return { canSend: false, reason: 'WINDOW_CLOSED' };
  return { canSend: true };
}

/** `isChannelConnected` (S.3.3): shu segment uchun kanal akkaunti ulanganmi. */
export async function isChannelConnected(channel: Channel, segment?: Segment): Promise<boolean> {
  if (!getAdapter(channel)) return false;
  const accs = await loadAccounts(prisma, { channel });
  return accs.some((a) => a.isActive && (!segment || accountServes(a, segment)));
}

export { reasonRequiredError };
export const isServiceUser = (a: ServiceActor): a is Actor => isUserActor(a);
