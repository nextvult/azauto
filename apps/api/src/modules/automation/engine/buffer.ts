import { prisma, transaction } from '../../../lib/prisma.js';
import { notifyUserExternal, type ExternalMessage } from '../../notifications/external.js';
import { clock } from './state.js';

/**
 * Jamlanma buferi (6.5.5): har hodisa `RuleFiring`ga `BUFFERED` holatda (`recipientIds` bilan)
 * yoziladi, `scheduleFlush(ruleKey)` 60 soniyalik flush job'ini qo'yadi. Flush shu qoidaning
 * `BUFFERED` yozuvlarini (`FOR UPDATE SKIP LOCKED` — ikki worker bir yozuvni olmaydi) qabul
 * qiluvchi bo'yicha guruhlaydi, har biriga bitta Telegram yuboradi va yozuvlarni `DONE` qiladi.
 * Bufer bazada — worker qayta ishga tushsa ham yo'qolmaydi.
 */

export interface BufferedItem {
  firingId: string;
  clientId: string | null;
  dealId: string | null;
  taskId: string | null;
  data: Record<string, unknown>;
}

export async function flushBuffered(
  ruleKey: string,
  build: (userId: string, items: BufferedItem[]) => ExternalMessage | null,
  o: { limit?: number } = {},
): Promise<{ recipients: number; items: number }> {
  return transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{
          id: string;
          clientId: string | null;
          dealId: string | null;
          taskId: string | null;
          recipientIds: string[];
          data: Record<string, unknown>;
        }>
      >`
        SELECT id, "clientId", "dealId", "taskId", "recipientIds", data FROM "RuleFiring"
        WHERE "ruleKey" = ${ruleKey} AND status = 'BUFFERED'
        ORDER BY id LIMIT ${o.limit ?? 1000} FOR UPDATE SKIP LOCKED`;
      if (!rows.length) return { recipients: 0, items: 0 };
      const byUser = new Map<string, BufferedItem[]>();
      for (const r of rows) {
        const item: BufferedItem = {
          firingId: r.id,
          clientId: r.clientId,
          dealId: r.dealId,
          taskId: r.taskId,
          data: r.data ?? {},
        };
        for (const u of r.recipientIds) {
          const list = byUser.get(u) ?? [];
          list.push(item);
          byUser.set(u, list);
        }
      }
      let sent = 0;
      for (const [userId, items] of byUser) {
        const msg = build(userId, items);
        if (!msg) continue;
        // `tx` bilan: commit'dan keyin yuboriladi; dedupe — eng birinchi yozuv bo'yicha.
        await notifyUserExternal(userId, msg, {
          tx,
          dedupeKey: `${ruleKey}.flush.${items[0]!.firingId}.${userId}`,
        });
        sent += 1;
      }
      await tx.ruleFiring.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { status: 'DONE', updatedAt: clock.now() },
      });
      return { recipients: sent, items: rows.length };
    },
    { timeout: 30_000 },
  );
}

/** Testlar va panel: qoidada kutayotgan bufer yozuvlari soni. */
export async function bufferedCount(ruleKey: string): Promise<number> {
  return prisma.ruleFiring.count({ where: { ruleKey, status: 'BUFFERED' } });
}
