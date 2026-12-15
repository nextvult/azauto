import { domainEvents } from '../../lib/domainEvents.js';
import { withTx, type Tx } from '../../lib/prisma.js';
import { clearNeedsReply } from '../deals/deals.service.js';
import { conversationChanged } from './realtime.js';

type Opts = { tx?: Tx };

/**
 * `markConversationReplied` (2.7.5, S.3.3): xodim javobi kanalga ketdi (yoki qo'ng'iroqda
 * gaplashdi). Mijoz bu orada yana yozgan bo'lsa (`at < lastInboundAt`) belgi qoladi.
 */
export async function markConversationReplied(
  input: { clientId: string; userId: string | null; via: 'MESSAGE' | 'CALL'; at: Date },
  opts: Opts = {},
): Promise<{ replied: boolean }> {
  return withTx(opts.tx, async (tx) => {
    const conv = await tx.conversation.findUnique({
      where: { clientId: input.clientId },
      select: { lastInboundAt: true },
    });
    if (conv?.lastInboundAt && input.at.getTime() < conv.lastInboundAt.getTime()) {
      return { replied: false };
    }
    // 1-modul: mijozning hamma murojaatlarida `needsReply = false`; trigger suhbatni yangilaydi.
    await clearNeedsReply(input.clientId, { tx });
    await tx.conversation.updateMany({
      where: { clientId: input.clientId },
      data: { unreadCount: 0 },
    });
    const deal = await tx.deal.findFirst({
      where: { clientId: input.clientId, status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
      select: { id: true },
    });
    await domainEvents.emit(
      'conversation.replied',
      {
        clientId: input.clientId,
        dealId: deal?.id ?? null,
        userId: input.userId,
        via: input.via,
        at: input.at.toISOString(),
      },
      { tx },
    );
    conversationChanged(tx, input.clientId);
    return { replied: true };
  });
}
