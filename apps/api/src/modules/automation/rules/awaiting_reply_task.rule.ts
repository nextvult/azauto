import type { SettingValue } from '@azauto/shared';
import { Prisma, prisma } from '../../../lib/prisma.js';
import { notify } from '../../notifications/notifications.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { getClientTaskState, upsertAutoTask } from '../../tasks/auto.service.js';
import { isWorkTime, nextDayDue } from '../engine/common.js';
import { listen, type RuleContext, type RuleDefinition } from '../engine/registry.js';
import { runFlags } from '../engine/runner.js';
import { exclusionOf, loadSubject } from '../engine/subject.js';
import { episodeStart, isActiveDeal, stillAwaiting, taskSkipReason } from './_awaiting.js';
import { queueOverdueAlert } from './_overdue.js';
import { base } from './_base.js';

/**
 * 6.6.5 `awaiting_reply_task`: mijoz yozdi va `taskAfterMinutes` (15) javob yo'q → mas'ulga
 * bitta vazifa. DELAYED (`awaitingSince + 15`) + RECONCILE 15 daq + qo'lda (limitsiz).
 * Dedupe `{clientId}.{awaitingMessageId}` — xodim vazifani qo'lda yopsa ham shu epizodga
 * qayta qo'yilmaydi. «Javob» = xodimning qo'lda xabari yoki suhbat (kechki avtojavob emas).
 */

type P = SettingValue<'automation.awaitingReply'>;
const KEY = 'awaiting_reply_task';
const PAGE = 500;

/** Shartlarni tekshirib vazifa qo'yish (job, RECONCILE va qo'lda ishga tushirish). */
export async function evaluateAwaitingTask(
  clientId: string,
  messageId: string,
  ctx: RuleContext<P>,
): Promise<void> {
  const dedupeKey = `${clientId}.${messageId}`;
  const spec = { dedupeKey, action: 'TASK' as const, clientId };
  const s = await loadSubject(clientId);
  const ex = exclusionOf(s);
  if (ex || !s) {
    await ctx.skip(spec, ex ?? 'CLIENT_DELETED');
    return;
  }
  if (s.client.segment !== 'RETAIL') {
    await ctx.skip(spec, 'WHOLESALE');
    return;
  }
  if (s.state?.awaitingMessageId !== messageId) {
    await ctx.skip(spec, 'REPLIED');
    return;
  }
  if (!isActiveDeal(s.deal?.status)) {
    await ctx.skip({ ...spec, dealId: s.deal?.id ?? null }, 'DEAL_NOT_OPEN');
    return;
  }
  const ownerId = s.client.ownerId;
  if (!ownerId) {
    await ctx.skip({ ...spec, dealId: s.deal.id }, 'NO_OWNER');
    return;
  }
  if ((await getClientTaskState(clientId)).hasOpenTask) {
    await ctx.skip({ ...spec, dealId: s.deal.id }, 'HAS_OPEN_TASK');
    return;
  }
  const now = ctx.now;
  const dueAt = (await isWorkTime(now, ctx.tz)) ? now : await nextDayDue(now, ctx.tz);
  const out = await ctx.fire(
    {
      ...spec,
      dealId: s.deal.id,
      recipientIds: [ownerId],
      data: {
        awaitingSince: s.state.awaitingSince?.toISOString() ?? null,
        dueAt: dueAt.toISOString(),
      },
      detail: 'task.auto.awaiting_reply',
    },
    async (tx, firingId) => {
      const r = await upsertAutoTask(
        {
          clientId,
          dealId: s.deal!.id,
          kind: 'AWAITING_REPLY',
          dueAt,
          line: { code: 'task.auto.awaiting_reply' },
          ownerId,
          actorType: 'AI',
          onlyIf: { noOpenTask: true },
          source: { ruleKey: KEY, firingId },
        },
        { tx },
      );
      if (!r.task || r.action === 'SKIPPED') {
        return { status: 'SKIPPED', reason: taskSkipReason(r.skipReason) };
      }
      await notify(
        {
          type: 'NO_REPLY',
          userIds: [ownerId],
          clientId,
          taskId: r.task.id,
          data: { clientName: s.client.name, awaitingSince: s.state!.awaitingSince?.toISOString() },
        },
        { tx },
      );
      return { taskId: r.task.id, data: { taskDueAt: r.task.dueAt.toISOString() } };
    },
    async (tx) => {
      if (!(await stillAwaiting(clientId, messageId, tx))) return { skip: 'REPLIED' };
      if ((await getClientTaskState(clientId, { tx })).hasOpenTask)
        return { skip: 'HAS_OPEN_TASK' };
      return null;
    },
  );
  if (out.status === 'DONE') {
    const f = await prisma.ruleFiring.findUnique({
      where: { id: out.firingId },
      select: { taskId: true },
    });
    const task = f?.taskId
      ? await prisma.task.findUnique({ where: { id: f.taskId }, select: { id: true, dueAt: true } })
      : null;
    if (task) await queueOverdueAlert(task.id, task.dueAt);
  }
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.awaitingReply'),
  listens: [
    listen<'message.received', P>('message.received', async (e, ctx) => {
      if (e.segment !== 'RETAIL') return;
      const since = await episodeStart(e.clientId, e.messageId);
      if (!since) return;
      await ctx.schedule(
        `${e.clientId}.${e.messageId}`,
        new Date(since.getTime() + ctx.params.taskAfterMinutes * 60_000),
        { clientId: e.clientId, messageId: e.messageId },
      );
    }),
  ],
  async onJob(job, ctx) {
    await evaluateAwaitingTask(String(job.data.clientId), String(job.data.messageId), ctx);
  },
  limiter: async () => {
    const p = await getSetting('automation.awaitingReply');
    return { max: p.taskBatch.max, durationMs: p.taskBatch.perMinutes * 60_000 };
  },
  manualRun: { unlimited: true },
  schedule: { every: 15 * 60_000, trigger: 'RECONCILE' },
  /**
   * RECONCILE (15 daq): kutish `taskAfterMinutes`dan oshgan, shu epizod uchun harakat yo'q →
   * job qo'yiladi (navbat tezligi chegarasi bilan). Qo'lda («AI hozir vazifa qo'ysin») —
   * limitsiz, darhol bajariladi (6.6.5).
   */
  async run(ctx) {
    const unlimited = !!runFlags.get(ctx)?.unlimited;
    const cutoff = new Date(ctx.now.getTime() - ctx.params.taskAfterMinutes * 60_000);
    let cursor: Date | null = null;
    for (;;) {
      const rows: Array<{ clientId: string; messageId: string; since: Date }> =
        await prisma.$queryRaw`
        SELECT s."clientId", s."awaitingMessageId" AS "messageId", s."awaitingSince" AS since
        FROM "AutomationClientState" s
        WHERE s.segment = 'RETAIL' AND s."awaitingSince" <= ${cutoff}
          AND s."awaitingMessageId" IS NOT NULL
          ${cursor ? Prisma.sql`AND s."awaitingSince" > ${cursor}` : Prisma.empty}
          AND NOT EXISTS (SELECT 1 FROM "RuleFiring" f WHERE f."ruleKey" = ${KEY}
            AND f."dedupeKey" = s."clientId"::text || '.' || s."awaitingMessageId"::text)
        ORDER BY s."awaitingSince" LIMIT ${PAGE}`;
      ctx.count('scanned', rows.length);
      for (const r of rows) {
        if (unlimited) {
          try {
            await evaluateAwaitingTask(r.clientId, r.messageId, ctx);
          } catch {
            ctx.count('failed');
          }
        } else {
          await ctx.schedule(`${r.clientId}.${r.messageId}`, ctx.now, {
            clientId: r.clientId,
            messageId: r.messageId,
          });
        }
      }
      if (rows.length < PAGE) break;
      cursor = rows[rows.length - 1]!.since;
    }
  },
};
