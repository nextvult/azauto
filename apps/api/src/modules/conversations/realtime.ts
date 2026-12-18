import { logger } from '../../lib/logger.js';
import { prisma, type Tx } from '../../lib/prisma.js';
import { emitTo, rooms } from '../../lib/socket.js';
import { conversationRooms, later, messageRooms } from './conv.events.js';
import { toConversationRows, toMessageDtos } from './dto.js';

/** Socket hodisalari (2.17.2): commit'dan keyin qatorni o'qib yuboriladi. */

export async function publishConversation(
  clientId: string,
  previousOwnerId?: string | null,
): Promise<void> {
  const c = await prisma.conversation.findUnique({ where: { clientId } });
  if (!c) return;
  const to = conversationRooms(c, previousOwnerId);
  if (c.isDeleted) {
    emitTo(to, 'conversation.removed', { clientId });
    return;
  }
  const [row] = await toConversationRows([c]);
  // Chatni ochib turganlar (`conv:{clientId}`) ham ro'yxat qatori o'zgarganini oladi.
  emitTo([...to, rooms.conv(clientId)], 'conversation.updated', {
    ...row,
    previousOwnerId: previousOwnerId ?? null,
  });
  // 3.19.2: o'qilmagan suhbatlar soni o'zgarishi mumkin.
  emitTo(to, 'badges.changed', { keys: ['conversationsUnread'] });
}

export function conversationChanged(
  tx: Tx | undefined,
  clientId: string,
  previousOwnerId?: string | null,
): void {
  later(tx, () =>
    publishConversation(clientId, previousOwnerId).catch((err: unknown) =>
      logger.error({ err, clientId }, 'conversation.updated yuborilmadi'),
    ),
  );
}

export function messagesCreated(tx: Tx | undefined, messageIds: string[]): void {
  if (!messageIds.length) return;
  later(tx, async () => {
    try {
      const rows = await prisma.message.findMany({
        where: { id: { in: messageIds } },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      });
      const dtos = await toMessageDtos(rows, null);
      for (const d of dtos) emitTo(messageRooms(d.clientId, d.type), 'message.created', d);
    } catch (err) {
      logger.error({ err }, 'message.created yuborilmadi');
    }
  });
}
