import type { CallResult, Channel, MessageAuthorType } from '@azauto/shared';
import { AppError } from '../../lib/errors.js';
import { isUniqueViolation, prisma, withTx, type Tx } from '../../lib/prisma.js';
import { appendMessage, type MessageRow } from './append.js';
import { emitMessageUpdated } from './conv.events.js';
import { conversationChanged, messagesCreated } from './realtime.js';

type Opts = { tx?: Tx };

export interface SaveSystemMessageInput {
  clientId: string;
  dealId?: string | null;
  type: 'EVENT' | 'NOTE' | 'ADMIN_NOTE';
  code?: string;
  params?: Record<string, unknown>;
  text?: string | null;
  /** `IN` — faqat mijoz harakati (forma, Lead Ads). */
  direction?: 'INTERNAL' | 'IN';
  channel?: Channel | null;
  authorType?: 'SYSTEM' | 'USER' | 'AI' | 'CLIENT';
  userId?: string | null;
  fileId?: string | null;
  idempotencyKey?: string;
}

/**
 * `saveSystemMessage` (2.16.2, S.3.3): hodisa qatorlari va tizim izohlari. Takror kalit bilan
 * chaqirilsa mavjud xabar qaytadi (async tinglovchilar idempotent).
 */
export async function saveSystemMessage(
  input: SaveSystemMessageInput,
  opts: Opts = {},
): Promise<MessageRow> {
  const run = (tx: Tx) => saveTx(tx, input);
  if (opts.tx) return run(opts.tx);
  try {
    return await withTx(undefined, run);
  } catch (err) {
    if (input.idempotencyKey && isUniqueViolation(err)) {
      const m = await prisma.message.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (m) return m;
    }
    throw err;
  }
}

async function saveTx(tx: Tx, input: SaveSystemMessageInput): Promise<MessageRow> {
  if (input.idempotencyKey) {
    const ex = await tx.message.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (ex) return ex;
  }
  const client = await tx.client.findUnique({
    where: { id: input.clientId },
    select: { id: true, segment: true, ownerId: true },
  });
  if (!client) throw new AppError('CLIENT_NOT_FOUND');
  const dealId =
    input.dealId !== undefined
      ? input.dealId
      : ((
          await tx.deal.findFirst({
            where: { clientId: client.id, status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
            select: { id: true },
          })
        )?.id ?? null);
  const direction = input.type === 'EVENT' ? (input.direction ?? 'INTERNAL') : 'INTERNAL';
  const authorType: MessageAuthorType =
    input.authorType ?? (direction === 'IN' ? 'CLIENT' : input.userId ? 'USER' : 'SYSTEM');
  const msg = await appendMessage(tx, {
    clientId: client.id,
    dealId,
    segment: client.segment,
    direction,
    type: input.type,
    authorType,
    userId: input.userId ?? null,
    channel: direction === 'IN' ? (input.channel ?? null) : null,
    text: input.text ?? null,
    payload:
      input.type === 'EVENT' ? { code: input.code ?? 'EVENT', params: input.params ?? {} } : {},
    fileId: input.fileId ?? null,
    idempotencyKey: input.idempotencyKey ?? null,
    ownerIdAtReceive: direction === 'IN' ? client.ownerId : null,
    occurredAt: new Date(),
  });
  if (input.fileId) {
    await tx.file.update({
      where: { id: input.fileId },
      data: { ownerType: 'Message', ownerId: msg.id, clientId: client.id },
    });
  }
  messagesCreated(tx, [msg.id]);
  if (direction === 'IN') conversationChanged(tx, client.id);
  return msg;
}

export interface UpsertCallMessageInput {
  callId: string;
  accountId: string;
  clientId: string;
  dealId?: string | null;
  direction: 'IN' | 'OUT';
  result: CallResult;
  durationSec?: number | null;
  userId?: string | null;
  recordingFileId?: string | null;
  at: Date;
}

/**
 * `upsertCallMessage` (2.16.2, S.3.3): chatdagi qo'ng'iroq qatori. `MessageExternalRef
 * (accountId, callId)` bo'yicha yangilanadi: «jiringlayapti» → natija → yozuv fayli.
 */
export async function upsertCallMessage(
  input: UpsertCallMessageInput,
  opts: Opts = {},
): Promise<MessageRow> {
  return withTx(opts.tx, async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`msgref:${input.accountId}:${input.callId}`}))`;
    const payload = {
      callId: input.callId,
      result: input.result,
      ...(input.durationSec != null ? { durationSec: input.durationSec } : {}),
      ...(input.userId ? { answeredById: input.userId } : {}),
    };
    const ref = await tx.messageExternalRef.findUnique({
      where: {
        channelAccountId_externalId: {
          channelAccountId: input.accountId,
          externalId: input.callId,
        },
      },
      select: { messageId: true },
    });
    if (ref) {
      const m = await tx.message.update({
        where: { id: ref.messageId },
        data: {
          payload: payload,
          ...(input.recordingFileId ? { fileId: input.recordingFileId } : {}),
          ...(input.userId ? { userId: input.userId } : {}),
        },
      });
      if (input.recordingFileId) {
        await tx.file.update({
          where: { id: input.recordingFileId },
          data: { ownerType: 'Message', ownerId: m.id, clientId: m.clientId },
        });
      }
      await emitMessageUpdated(tx, m.id, {
        payload,
        ...(input.recordingFileId ? { fileId: input.recordingFileId } : {}),
      });
      return m;
    }
    const client = await tx.client.findUnique({
      where: { id: input.clientId },
      select: { segment: true, ownerId: true },
    });
    if (!client) throw new AppError('CLIENT_NOT_FOUND');
    const dealId =
      input.dealId !== undefined
        ? input.dealId
        : ((
            await tx.deal.findFirst({
              where: { clientId: input.clientId, status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
              select: { id: true },
            })
          )?.id ?? null);
    const m = await appendMessage(tx, {
      clientId: input.clientId,
      dealId,
      segment: client.segment,
      direction: input.direction,
      type: 'CALL',
      authorType: input.direction === 'IN' ? 'CLIENT' : input.userId ? 'USER' : 'SYSTEM',
      userId: input.userId ?? null,
      channel: 'PHONE',
      channelAccountId: input.accountId,
      payload,
      fileId: input.recordingFileId ?? null,
      ownerIdAtReceive: input.direction === 'IN' ? client.ownerId : null,
      occurredAt: input.at,
    });
    await tx.messageExternalRef.create({
      data: { messageId: m.id, channelAccountId: input.accountId, externalId: input.callId },
    });
    if (input.recordingFileId) {
      await tx.file.update({
        where: { id: input.recordingFileId },
        data: { ownerType: 'Message', ownerId: m.id, clientId: input.clientId },
      });
    }
    messagesCreated(tx, [m.id]);
    conversationChanged(tx, input.clientId);
    return m;
  });
}
