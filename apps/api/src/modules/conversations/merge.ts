import { emitTo } from '../../lib/socket.js';
import type { ClientMergeContext } from '../clients/merge.service.js';
import { recomputeConversation } from './append.js';
import { conversationRooms, later } from './conv.events.js';
import { publishConversation } from './realtime.js';

/**
 * Mijozlarni birlashtirish hook'i `2.messages` (2.16.1, S.2.3): birlashtirish tranzaksiyasi ichida.
 */
export async function mergeConversationsHook(ctx: ClientMergeContext): Promise<void> {
  const { tx, primaryId: p, secondaryId: s } = ctx;
  // 1. Xabarlar va yopilgan (MERGED) murojaat xabarlari qolgan murojaatga.
  await tx.message.updateMany({ where: { clientId: s }, data: { clientId: p } });
  for (const mv of ctx.dealMoves) {
    await tx.message.updateMany({
      where: { dealId: mv.fromDealId },
      data: { dealId: mv.toDealId },
    });
  }
  // 2. Fayllar, aralashuvlar (noyoblik to'qnashsa `messageCount` qo'shiladi), qoralamalar.
  await tx.file.updateMany({ where: { clientId: s }, data: { clientId: p } });
  const ivs = await tx.intervention.findMany({ where: { clientId: s } });
  for (const iv of ivs) {
    const clash = await tx.intervention.findUnique({
      where: {
        userId_clientId_ownerId_localDate_kind: {
          userId: iv.userId,
          clientId: p,
          ownerId: iv.ownerId,
          localDate: iv.localDate,
          kind: iv.kind,
        },
      },
    });
    if (clash) {
      await tx.intervention.update({
        where: { id: clash.id },
        data: { messageCount: { increment: iv.messageCount } },
      });
      await tx.intervention.delete({ where: { id: iv.id } });
    } else {
      await tx.intervention.update({ where: { id: iv.id }, data: { clientId: p } });
    }
  }
  const drafts = await tx.messageDraft.findMany({ where: { clientId: s } });
  for (const d of drafts) {
    const own = await tx.messageDraft.findUnique({
      where: { userId_clientId: { userId: d.userId, clientId: p } },
    });
    await tx.messageDraft.delete({ where: { userId_clientId: { userId: d.userId, clientId: s } } });
    if (!own) {
      await tx.messageDraft.create({
        data: {
          userId: d.userId,
          clientId: p,
          mode: d.mode,
          text: d.text,
          replyToId: d.replyToId,
          fileIds: d.fileIds,
          targetKey: d.targetKey,
        },
      });
    }
  }
  // 3. Suhbat: ikkinchisi o'chiriladi, asosiysi qayta hisoblanadi (o'qilmaganlar yig'indisi).
  const [pc, sc] = await Promise.all([
    tx.conversation.findUnique({ where: { clientId: p } }),
    tx.conversation.findUnique({ where: { clientId: s } }),
  ]);
  if (sc) await tx.conversation.delete({ where: { clientId: s } });
  await recomputeConversation(p, tx, {
    unreadCount: (pc?.unreadCount ?? 0) + (sc?.unreadCount ?? 0),
    lastReadAt: pc?.lastReadAt ?? null,
    lastReadById: pc?.lastReadById ?? null,
  });
  // 4. Commit'dan keyin socket.
  if (sc) {
    later(tx, () =>
      emitTo(conversationRooms(sc), 'conversation.removed', { clientId: s, mergedInto: p }),
    );
  }
  later(tx, () => publishConversation(p));
}
