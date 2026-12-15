import type {
  Channel,
  InterventionKind,
  MessageAuthorType,
  MessageType,
  Segment,
} from '@azauto/shared';
import { afterCommit, prisma, type Tx } from '../../lib/prisma.js';
import { emitTo, rooms } from '../../lib/socket.js';

/**
 * 2-modul domen hodisalari (S.4.1) va socket qoidalari (2.17.2, S.4.2).
 * Vaqtlar ISO satr: async tinglovchilar payloadni JSON orqali oladi.
 */
declare module '../../lib/domainEvents.js' {
  interface DomainEvents {
    'message.received': {
      messageId: string;
      clientId: string;
      dealId: string | null;
      segment: Segment;
      channel: Channel | null;
      accountId: string | null;
      identityId: string | null;
      type: MessageType;
      kind: 'MESSAGE' | 'COMMENT' | 'FORM';
      textPreview: string;
      occurredAt: string;
      ownerIdAtReceive: string | null;
      isNewClient: boolean;
      isNewDeal: boolean;
    };
    'message.sent': {
      messageId: string;
      clientId: string;
      dealId: string | null;
      segment: Segment;
      authorType: MessageAuthorType;
      userId?: string | null;
      channel: Channel | null;
      accountId: string | null;
      purpose?: string | null;
      at: string;
    };
    'message.failed': {
      messageId: string;
      clientId: string;
      userId?: string | null;
      authorType: MessageAuthorType;
      channel: Channel | null;
      accountId: string | null;
      reason: string;
      purpose?: string | null;
      idempotencyKey?: string | null;
    };
    'message.note_created': {
      messageId: string;
      clientId: string;
      authorId: string;
      mentions: string[];
      isAdminNote: boolean;
    };
    'conversation.replied': {
      clientId: string;
      dealId: string | null;
      userId: string | null;
      via: 'MESSAGE' | 'CALL';
      at: string;
    };
    'intervention.created': {
      interventionId: string;
      userId: string;
      ownerId: string;
      clientId: string;
      kind: InterventionKind;
      reasonCode: string | null;
    };
    // --- Keyingi modullar hodisalari (S.4.1). 2-modul ularni tinglaydi (2.16.2); egasi modul
    // o'z faylida xuddi shu tur bilan e'lon qiladi (interfeys birlashadi). ---
    'task.completed': {
      taskId: string;
      clientId: string;
      dealId: string | null;
      type: string;
      result: string | null;
      comment: string | null;
      closedByType: 'USER' | 'AI' | 'SYSTEM';
      closedById: string | null;
      closeReason: string | null;
    };
    'invoice.paid': {
      invoiceId: string;
      orderId: string | null;
      clientId: string;
      provider: string;
      amountUzs: string;
    };
    'invoice.refunded': {
      invoiceId: string;
      orderId: string | null;
      clientId: string;
      provider: string;
      amountUzs: string;
    };
    'receipt.confirmed': {
      receiptId: string;
      clientId: string;
      orderId?: string | null;
      locale: string;
    };
  }
}

/** Suhbat qatorini ko'ra oladiganlar (2.17.2): mas'ul yoki segment, doim `admins`. */
export function conversationRooms(
  v: { segment: Segment; ownerId: string | null },
  previousOwnerId?: string | null,
): string[] {
  const out = v.ownerId
    ? [rooms.user(v.ownerId), rooms.admins]
    : [rooms.segment(v.segment), rooms.admins];
  if (previousOwnerId && previousOwnerId !== v.ownerId) out.push(rooms.user(previousOwnerId));
  return out;
}

/** Xabar hodisasi xonasi: `ADMIN_NOTE` faqat `convadm:` ga. */
export function messageRooms(clientId: string, type: MessageType): string[] {
  return type === 'ADMIN_NOTE' ? [rooms.convadm(clientId)] : [rooms.conv(clientId)];
}

/** Commit'dan keyin (tx yo'q bo'lsa darhol). */
export function later(tx: Tx | undefined, fn: () => unknown): void {
  if (tx) afterCommit(tx, fn);
  else void Promise.resolve().then(fn);
}

export function emitLater(tx: Tx | undefined, to: string[], event: string, payload: unknown): void {
  later(tx, () => emitTo(to, event, payload));
}

/** `message.updated { clientId, messageId, changes }` (2.17.2). */
export async function emitMessageUpdated(
  tx: Tx | undefined,
  messageId: string,
  changes: Record<string, unknown>,
): Promise<void> {
  const m = await (tx ?? prisma).message.findUnique({
    where: { id: messageId },
    select: { clientId: true, type: true },
  });
  if (!m) return;
  emitLater(tx, messageRooms(m.clientId, m.type), 'message.updated', {
    clientId: m.clientId,
    messageId,
    changes,
  });
}
