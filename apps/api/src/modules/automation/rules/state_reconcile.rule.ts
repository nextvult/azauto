import { prisma } from '../../../lib/prisma.js';
import { reconcileStates } from '../engine/projection.js';
import type { RuleDefinition } from '../engine/registry.js';
import { base } from './_base.js';

/**
 * 6.4.11 `state_reconcile` (har kuni 04:00, o'chirib bo'lmaydi): oxirgi 30 kunda faol mijozlar
 * proyeksiyasi 2-modul `getConversationState` bilan solishtiriladi va farq tuzatiladi
 * (1000 tadan). Yangi o'rnatishda `pnpm automation:rebuild-state` hammasini quradi.
 */

const KEY = 'state_reconcile';
const BATCH = 1000;
const DAY = 86_400_000;

export async function reconcileActiveClients(
  since: Date | null,
): Promise<{ scanned: number; fixed: number }> {
  let cursor: string | null = null;
  let scanned = 0;
  let fixed = 0;
  for (;;) {
    const rows: Array<{ id: string }> = await prisma.client.findMany({
      where: {
        deletedAt: null,
        ...(since ? { lastMessageAt: { gte: since } } : {}),
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: BATCH,
    });
    if (!rows.length) break;
    scanned += rows.length;
    fixed += await reconcileStates(rows.map((r) => r.id));
    cursor = rows[rows.length - 1]!.id;
    if (rows.length < BATCH) break;
  }
  return { scanned, fixed };
}

export const rule: RuleDefinition = {
  ...base(KEY),
  schedule: { cron: '0 4 * * *' },
  async run(ctx) {
    // Oldindan ko'rish va quruq rejim proyeksiyani o'zgartirmaydi (6.4.9).
    if (ctx.preview || ctx.rule.dryRun) return;
    const r = await reconcileActiveClients(new Date(ctx.now.getTime() - 30 * DAY));
    ctx.count('scanned', r.scanned);
    ctx.count('affected', r.fixed);
  },
};
