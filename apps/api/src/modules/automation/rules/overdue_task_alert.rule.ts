import type { SettingValue } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';
import { getSetting } from '../../settings/settings.service.js';
import { getTask } from '../../tasks/auto.service.js';
import { flushBuffered, type BufferedItem } from '../engine/buffer.js';
import { isWorkTime, nextWorkOpen } from '../engine/common.js';
import { scheduleFlush } from '../engine/queues.js';
import { listen, type RuleDefinition } from '../engine/registry.js';
import { admins } from '../engine/subject.js';
import { OVERDUE_KEY, overdueDedupeKey, queueOverdueAlert } from './_overdue.js';
import { base } from './_base.js';

/**
 * 6.6.8 `overdue_task_alert`: 6-modul qo'ygan vazifa (`silence_15min`, `awaiting_reply_task`)
 * muddatidan `afterMinutes` (15) o'tib ham ochiq → adminlarga jamlanma (bufer, 6.5.5).
 * Job `_overdue.ts`dagi `queueOverdueAlert` bilan qo'yiladi; `task.updated` (`changes.dueAt`)
 * kelsa yangi muddat uchun yangi job (eski job `dueAt` mos kelmagani uchun jim o'tadi).
 */

type P = SettingValue<'automation.overdueAlert'>;
/** Shu qoidalar yaratgan vazifalar kuzatiladi (6.6.8 «Rejalash»). */
const SOURCE_RULES = new Set(['silence_15min', 'awaiting_reply_task']);

interface Item {
  ownerId: string;
  ownerName: string;
  clientId: string;
  clientName: string;
  titleCode: string | null;
  dueAt: string;
}

/** Vazifa sarlavhasi kodi: shu `autoKind` qatorining `code`i (bo'lmasa birinchi qator). */
function titleCodeOf(autoKind: string | null, lines: unknown): string | null {
  const list = Array.isArray(lines) ? (lines as Array<{ kind?: string; code?: string }>) : [];
  return (list.find((l) => l.kind === autoKind) ?? list[0])?.code ?? null;
}

export function buildOverdueMessage(items: BufferedItem[], perEmployeeMax: number) {
  const groups = new Map<string, { ownerId: string; ownerName: string; items: Item[] }>();
  for (const it of items) {
    const d = it.data as unknown as Item;
    const g = groups.get(d.ownerId) ?? { ownerId: d.ownerId, ownerName: d.ownerName, items: [] };
    g.items.push(d);
    groups.set(d.ownerId, g);
  }
  return {
    code: 'automation.overdue_tasks_admin',
    params: {
      total: items.length,
      employees: [...groups.values()].map((g) => ({
        ownerId: g.ownerId,
        ownerName: g.ownerName,
        items: g.items
          .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
          .slice(0, perEmployeeMax)
          .map((x) => ({
            clientId: x.clientId,
            clientName: x.clientName,
            titleCode: x.titleCode,
            dueAt: x.dueAt,
          })),
        more: Math.max(0, g.items.length - perEmployeeMax),
      })),
    },
  };
}

export const rule: RuleDefinition<P> = {
  ...base(OVERDUE_KEY),
  loadParams: () => getSetting('automation.overdueAlert'),
  listens: [
    listen<'task.updated', P>('task.updated', async (e) => {
      if (!e.changes.dueAt) return;
      const t = await getTask(e.taskId);
      if (!t || t.status !== 'OPEN' || t.segment !== 'RETAIL') return;
      const src = (t.meta as { source?: { ruleKey?: string } } | null)?.source?.ruleKey;
      if (!src || !SOURCE_RULES.has(src)) return;
      await queueOverdueAlert(t.id, t.dueAt);
    }),
  ],
  async onJob(job, ctx) {
    const taskId = String(job.data.taskId);
    const dueAt = new Date(String(job.data.dueAt));
    const t = await getTask(taskId);
    const spec = {
      dedupeKey: overdueDedupeKey(taskId, dueAt),
      action: 'NOTIFY' as const,
      clientId: t?.clientId ?? null,
      taskId,
    };
    if (!t || t.status !== 'OPEN') {
      await ctx.skip(spec, 'TASK_CLOSED');
      return;
    }
    // Muddat o'zgargan: yangi muddat uchun alohida job bor (`task.updated`) — bu jim o'tadi.
    if (t.dueAt.getTime() !== dueAt.getTime()) return;
    if (t.segment !== 'RETAIL') {
      await ctx.skip(spec, 'WHOLESALE');
      return;
    }
    if (!(await isWorkTime(ctx.now, ctx.tz)))
      return { rescheduleAt: await nextWorkOpen(ctx.now, ctx.tz) };
    const recipients = await admins();
    if (!recipients.length) {
      await ctx.skip(spec, 'NO_RECIPIENTS');
      return;
    }
    const [owner, client] = await Promise.all([
      prisma.user.findUnique({ where: { id: t.ownerId }, select: { name: true } }),
      prisma.client.findUnique({ where: { id: t.clientId }, select: { name: true } }),
    ]);
    const data: Item = {
      ownerId: t.ownerId,
      ownerName: owner?.name ?? '',
      clientId: t.clientId,
      clientName: client?.name ?? '',
      titleCode: titleCodeOf(t.autoKind, t.autoLines),
      dueAt: t.dueAt.toISOString(),
    };
    const out = await ctx.fire(
      {
        ...spec,
        clientId: t.clientId,
        dealId: t.dealId,
        recipientIds: recipients,
        data: { ...data },
      },
      () => Promise.resolve({ status: 'BUFFERED' as const, recipientIds: recipients }),
      async (tx) => {
        const cur = await tx.task.findUnique({
          where: { id: taskId },
          select: { status: true, dueAt: true },
        });
        if (!cur || cur.status !== 'OPEN') return { skip: 'TASK_CLOSED' };
        if (cur.dueAt.getTime() !== dueAt.getTime()) return { skip: 'STATE_CHANGED' };
        return null;
      },
    );
    if (out.status === 'BUFFERED') await scheduleFlush(OVERDUE_KEY);
    return;
  },
  async flush(ctx) {
    await flushBuffered(OVERDUE_KEY, (_userId, items) =>
      buildOverdueMessage(items, ctx.params.perEmployeeMax),
    );
  },
};
