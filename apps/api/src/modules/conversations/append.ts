import type {
  Channel,
  MessageAuthorType,
  MessageDirection,
  MessageStatus,
  MessageType,
  Segment,
} from '@azauto/shared';
import { type Prisma, type Tx } from '../../lib/prisma.js';
import { touchClientMessageTimes } from '../clients/clients.service.js';

/**
 * Xabar yozishning yagona yo'li (2.2.4): `appendMessage` xabarni qo'shadi, `Conversation`
 * qatorini yangilaydi (2.4) va 1-modul servisi orqali `Client` vaqtlarini yangilaydi.
 * Hodisalarni chaqiruvchi (commit'dan keyin) yuboradi.
 */

export interface AppendInput {
  id?: string;
  clientId: string;
  dealId?: string | null;
  segment: Segment;
  direction: MessageDirection;
  type: MessageType;
  authorType: MessageAuthorType;
  userId?: string | null;
  channel?: Channel | null;
  channelAccountId?: string | null;
  identityId?: string | null;
  address?: string | null;
  text?: string | null;
  payload?: Record<string, unknown>;
  fileId?: string | null;
  replyToId?: string | null;
  forwardedFromId?: string | null;
  batchId?: string | null;
  mentions?: string[];
  status?: MessageStatus | null;
  idempotencyKey?: string | null;
  templateId?: string | null;
  interventionId?: string | null;
  ownerIdAtReceive?: string | null;
  ownerIdAtSend?: string | null;
  purpose?: string | null;
  occurredAt: Date;
  sentAt?: Date | null;
}

export type MessageRow = Prisma.MessageGetPayload<object>;

/** Ro'yxatdagi «oxirgi xabar» matni (120 belgi). */
export function previewOf(m: {
  text?: string | null;
  type: MessageType;
  payload?: Record<string, unknown> | null;
}): string {
  if (m.text) return m.text.replace(/\s+/g, ' ').trim().slice(0, 120);
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  if (m.type === 'LOCATION') return str(m.payload?.label).slice(0, 120);
  if (m.type === 'CONTACT') return str(m.payload?.name).slice(0, 120);
  return '';
}

/** IN xabar o'qilmaganlar soniga qo'shiladimi (qo'ng'iroq qatori qo'shilmaydi). */
const countsUnread = (d: AppendInput) => d.direction === 'IN' && d.type !== 'CALL';

export async function appendMessage(tx: Tx, data: AppendInput): Promise<MessageRow> {
  const msg = await tx.message.create({
    data: {
      ...(data.id ? { id: data.id } : {}),
      clientId: data.clientId,
      dealId: data.dealId ?? null,
      segment: data.segment,
      direction: data.direction,
      type: data.type,
      authorType: data.authorType,
      userId: data.userId ?? null,
      channel: data.channel ?? null,
      channelAccountId: data.channelAccountId ?? null,
      identityId: data.identityId ?? null,
      address: data.address ?? null,
      text: data.text ?? null,
      payload: (data.payload ?? {}) as Prisma.InputJsonValue,
      fileId: data.fileId ?? null,
      replyToId: data.replyToId ?? null,
      forwardedFromId: data.forwardedFromId ?? null,
      batchId: data.batchId ?? null,
      mentions: data.mentions ?? [],
      status: data.status ?? null,
      idempotencyKey: data.idempotencyKey ?? null,
      templateId: data.templateId ?? null,
      interventionId: data.interventionId ?? null,
      ownerIdAtReceive: data.direction === 'IN' ? (data.ownerIdAtReceive ?? null) : null,
      ownerIdAtSend: data.ownerIdAtSend ?? null,
      purpose: data.purpose ?? null,
      occurredAt: data.occurredAt,
      sentAt: data.sentAt ?? null,
    },
  });
  if (data.direction === 'INTERNAL') return msg;

  // 2.4.4: kechikib kelgan eski xabar yangi ko'rinishni bosib ketmaydi.
  const preview = previewOf({ ...data, payload: data.payload ?? null });
  const isIn = data.direction === 'IN';
  const unread = countsUnread(data) ? 1 : 0;
  const channels = data.channel ? [data.channel] : [];
  const ch = data.channel ?? null;
  const [conv] = await tx.$queryRaw<
    Array<{ lastMessageId: string; lastMessageAt: Date; lastInboundAt: Date | null }>
  >`
    INSERT INTO "Conversation" AS cv ("clientId", segment, "ownerId", "isDeleted", "activeDealId",
      "activeDealStatus", "needsReply", "unreadCount", channels, "lastMessageId", "lastMessageAt",
      "lastMessageType", "lastMessagePreview", "lastMessageDirection", "lastMessageAuthorType",
      "lastMessageChannel", "lastMessageStatus", "lastInboundAt", "lastInboundPreview",
      "lastInboundChannel", "createdAt", "updatedAt")
    SELECT c.id, c.segment, c."ownerId", c."deletedAt" IS NOT NULL, d.id, d.status,
      COALESCE(d."needsReply", false), ${unread}, ${channels}::"Channel"[], ${msg.id}::uuid,
      ${data.occurredAt}, ${data.type}::"MessageType", ${preview},
      ${data.direction}::"MessageDirection", ${data.authorType}::"MessageAuthorType",
      ${ch}::"Channel", ${data.status ?? null}::"MessageStatus",
      ${isIn ? data.occurredAt : null}::timestamptz, ${isIn ? preview : null},
      ${isIn ? ch : null}::"Channel", now(), now()
    FROM "Client" c
    LEFT JOIN "Deal" d ON d."clientId" = c.id AND d.status IN ('UNSORTED', 'OPEN', 'SPAM')
    WHERE c.id = ${data.clientId}::uuid
    ON CONFLICT ("clientId") DO UPDATE SET
      "unreadCount" = cv."unreadCount" + EXCLUDED."unreadCount",
      channels = CASE WHEN EXCLUDED.channels <@ cv.channels THEN cv.channels
        ELSE cv.channels || EXCLUDED.channels END,
      "lastMessageId" = CASE WHEN EXCLUDED."lastMessageAt" >= cv."lastMessageAt"
        THEN EXCLUDED."lastMessageId" ELSE cv."lastMessageId" END,
      "lastMessageType" = CASE WHEN EXCLUDED."lastMessageAt" >= cv."lastMessageAt"
        THEN EXCLUDED."lastMessageType" ELSE cv."lastMessageType" END,
      "lastMessagePreview" = CASE WHEN EXCLUDED."lastMessageAt" >= cv."lastMessageAt"
        THEN EXCLUDED."lastMessagePreview" ELSE cv."lastMessagePreview" END,
      "lastMessageDirection" = CASE WHEN EXCLUDED."lastMessageAt" >= cv."lastMessageAt"
        THEN EXCLUDED."lastMessageDirection" ELSE cv."lastMessageDirection" END,
      "lastMessageAuthorType" = CASE WHEN EXCLUDED."lastMessageAt" >= cv."lastMessageAt"
        THEN EXCLUDED."lastMessageAuthorType" ELSE cv."lastMessageAuthorType" END,
      "lastMessageChannel" = CASE WHEN EXCLUDED."lastMessageAt" >= cv."lastMessageAt"
        THEN EXCLUDED."lastMessageChannel" ELSE cv."lastMessageChannel" END,
      "lastMessageStatus" = CASE WHEN EXCLUDED."lastMessageAt" >= cv."lastMessageAt"
        THEN EXCLUDED."lastMessageStatus" ELSE cv."lastMessageStatus" END,
      "lastMessageAt" = GREATEST(cv."lastMessageAt", EXCLUDED."lastMessageAt"),
      "lastInboundAt" = CASE WHEN EXCLUDED."lastInboundAt" IS NOT NULL
          AND (cv."lastInboundAt" IS NULL OR EXCLUDED."lastInboundAt" >= cv."lastInboundAt")
        THEN EXCLUDED."lastInboundAt" ELSE cv."lastInboundAt" END,
      "lastInboundPreview" = CASE WHEN EXCLUDED."lastInboundAt" IS NOT NULL
          AND (cv."lastInboundAt" IS NULL OR EXCLUDED."lastInboundAt" >= cv."lastInboundAt")
        THEN EXCLUDED."lastInboundPreview" ELSE cv."lastInboundPreview" END,
      "lastInboundChannel" = CASE WHEN EXCLUDED."lastInboundAt" IS NOT NULL
          AND (cv."lastInboundAt" IS NULL OR EXCLUDED."lastInboundAt" >= cv."lastInboundAt")
        THEN EXCLUDED."lastInboundChannel" ELSE cv."lastInboundChannel" END,
      "updatedAt" = now()
    RETURNING cv."lastMessageId", cv."lastMessageAt", cv."lastInboundAt"`;

  // Client vaqtlari (1-modul servisi): faqat shu xabar eng yangisi bo'lsa.
  const latest = conv?.lastMessageId === msg.id;
  const latestIn = isIn && conv?.lastInboundAt?.getTime() === data.occurredAt.getTime();
  if (latest || latestIn) {
    await touchClientMessageTimes(
      data.clientId,
      {
        lastMessageAt: latest || !conv ? data.occurredAt : conv.lastMessageAt,
        ...(latestIn
          ? {
              lastInboundAt: data.occurredAt,
              lastInboundPreview: preview,
              lastInboundChannel: ch,
            }
          : {}),
        ...(data.direction === 'OUT' && latest ? { lastOutboundAt: data.occurredAt } : {}),
      },
      { tx },
    );
  }
  return msg;
}

/**
 * Mijoz bo'yicha yagona qulf. Bitta mijozning `Message`, `Conversation` va `Deal` qatorlariga
 * yozadigan har tranzaksiya avval shu qulfni oladi, shunda qulf tartibi hamma joyda bir xil:
 * `Client` → `Deal` → `Conversation`. Aks holda yuborish worker'i va kiruvchi xabar
 * bir-birini kutib qoladi (deadlock, `40P01`).
 * `FOR NO KEY UPDATE`: tashqi kalit tekshiruvi (`FOR KEY SHARE`) bu qulfda kutib qolmaydi.
 */
export async function lockClient(tx: Tx, clientId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${clientId}::uuid FOR NO KEY UPDATE`;
}

/** Oxirgi xabar holatini suhbat qatorida ham yangilash (2.7.4). */
export async function syncLastMessageStatus(
  tx: Tx,
  clientId: string,
  messageId: string,
  status: MessageStatus,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE "Conversation" SET "lastMessageStatus" = ${status}::"MessageStatus", "updatedAt" = now()
    WHERE "clientId" = ${clientId}::uuid AND "lastMessageId" = ${messageId}::uuid`;
}

/** Oxirgi xabar tahrirlansa yoki o'chirilsa (2.3.6). */
export async function syncLastMessagePreview(
  tx: Tx,
  clientId: string,
  messageId: string,
  preview: string,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE "Conversation" SET "lastMessagePreview" = ${preview.slice(0, 120)}, "updatedAt" = now()
    WHERE "clientId" = ${clientId}::uuid AND "lastMessageId" = ${messageId}::uuid`;
}

/**
 * `recomputeConversation` (2.4.4): qatorni `Message`, `Client` va `Deal`dan to'liq qayta
 * hisoblash (birlashtirish, `conversations:rebuild`). Xabari yo'q mijozda qator o'chiriladi.
 */
export async function recomputeConversation(
  clientId: string,
  tx: Tx,
  keep: { unreadCount?: number; lastReadAt?: Date | null; lastReadById?: string | null } = {},
): Promise<void> {
  const old = await tx.conversation.findUnique({ where: { clientId } });
  const last = await tx.message.findFirst({
    where: { clientId, direction: { in: ['IN', 'OUT'] } },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
  });
  if (!last) {
    await tx.conversation.deleteMany({ where: { clientId } });
    return;
  }
  const lastIn = await tx.message.findFirst({
    where: { clientId, direction: 'IN' },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
  });
  const ch = await tx.$queryRaw<Array<{ channel: Channel }>>`
    SELECT DISTINCT channel FROM "Message"
    WHERE "clientId" = ${clientId}::uuid AND channel IS NOT NULL AND direction <> 'INTERNAL'`;
  const client = await tx.client.findUniqueOrThrow({
    where: { id: clientId },
    select: { segment: true, ownerId: true, deletedAt: true },
  });
  const deal = await tx.deal.findFirst({
    where: { clientId, status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
    select: { id: true, status: true, needsReply: true },
  });
  let unreadCount = keep.unreadCount ?? old?.unreadCount;
  if (unreadCount === undefined) {
    const since = keep.lastReadAt ?? old?.lastReadAt ?? null;
    unreadCount = await tx.message.count({
      where: {
        clientId,
        direction: 'IN',
        type: { not: 'CALL' },
        ...(since ? { occurredAt: { gt: since } } : {}),
      },
    });
  }
  const pl = (last.payload ?? {}) as Record<string, unknown>;
  const data = {
    segment: client.segment,
    ownerId: client.ownerId,
    isDeleted: !!client.deletedAt,
    activeDealId: deal?.id ?? null,
    activeDealStatus: deal?.status ?? null,
    needsReply: deal?.needsReply ?? false,
    unreadCount,
    lastReadAt: keep.lastReadAt !== undefined ? keep.lastReadAt : (old?.lastReadAt ?? null),
    lastReadById: keep.lastReadById !== undefined ? keep.lastReadById : (old?.lastReadById ?? null),
    channels: ch.map((r) => r.channel),
    lastMessageId: last.id,
    lastMessageAt: last.occurredAt,
    lastMessageType: last.type,
    lastMessagePreview: previewOf({ text: last.text, type: last.type, payload: pl }),
    lastMessageDirection: last.direction,
    lastMessageAuthorType: last.authorType,
    lastMessageChannel: last.channel,
    lastMessageStatus: last.status,
    lastInboundAt: lastIn?.occurredAt ?? null,
    lastInboundPreview: lastIn
      ? previewOf({
          text: lastIn.text,
          type: lastIn.type,
          payload: (lastIn.payload ?? {}) as Record<string, unknown>,
        })
      : null,
    lastInboundChannel: lastIn?.channel ?? null,
  };
  await tx.conversation.upsert({
    where: { clientId },
    create: { clientId, ...data },
    update: data,
  });
}
