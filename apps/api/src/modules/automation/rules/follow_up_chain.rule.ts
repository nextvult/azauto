import { prisma, transaction, type Prisma } from '../../../lib/prisma.js';
import { tomorrowAt } from '../../../lib/time.js';
import { loseDeal } from '../../deals/deals.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { closeAutoTask, upsertAutoTask } from '../../tasks/auto.service.js';
import { lockAutomationClient, lockClientDeal } from '../engine/context.js';
import { onAutomationEvent } from '../engine/dispatch.js';
import { listen, type RuleContext, type RuleDefinition } from '../engine/registry.js';
import { clock } from '../engine/state.js';
import { exclusionOf, loadDeal, loadSubject, pauseUntil } from '../engine/subject.js';
import {
  ACTIVE,
  CHAIN_KEY,
  chainChanged,
  firstStepAt,
  startChainTx,
  stopChains,
  type ChainParams,
  type ChainRow,
} from './_chain.js';
import { base } from './_base.js';

/**
 * 6.6.3 `follow_up_chain` — «Qayta aloqa» zanjiri (2 kun, «Lid zanjiri»). Boshlanishi va
 * to'xtashi hodisalardan, qadamlar DUE_SCAN (har daqiqa, `FollowUpChain.nextStepAt`).
 * Qadam: `days` ta vazifa (`CHAIN_STEP`), keyingi qadam — `loseDeal(NO_ANSWER, auto_follow_up_2d)`.
 */

type P = ChainParams;

/** Murojaat «Qayta aloqa»ga kirdi: zanjir (qoida yoqiq va `deal.createdAt ≥ enabledAt`). */
async function onEnteredFollowUp(dealId: string, ctx: RuleContext<P>): Promise<void> {
  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    select: {
      id: true,
      clientId: true,
      segment: true,
      status: true,
      createdAt: true,
      stageChangedAt: true,
      stage: { select: { role: true } },
    },
  });
  if (!deal || deal.segment !== 'RETAIL' || deal.status !== 'OPEN') return;
  if (deal.stage?.role !== 'FOLLOW_UP') return;
  if (!ctx.rule.enabledAt || deal.createdAt < ctx.rule.enabledAt) return;
  if (ctx.rule.dryRun || ctx.preview) return;
  const s = await loadSubject(deal.clientId);
  if (exclusionOf(s) || s?.client.segment !== 'RETAIL') return;
  await transaction(async (tx) => {
    await lockAutomationClient(tx, deal.clientId);
    await startChainTx(
      tx,
      { dealId: deal.id, clientId: deal.clientId, enteredAt: deal.stageChangedAt ?? clock.now() },
      ctx.params,
      ctx.tz,
    );
  });
}

/** Har qadamdan oldin kutish (6.6.3): pauza, kelajak qo'lda vazifa, xodim surgan qadam vazifasi. */
async function waitUntilOf(c: ChainRow, now: Date): Promise<Date | null> {
  const s = await loadSubject(c.clientId);
  if (!s) return null;
  const dates: Date[] = [];
  const p = await pauseUntil(s, now);
  if (p) dates.push(p);
  if (c.currentTaskId) {
    const t = await prisma.task.findUnique({
      where: { id: c.currentTaskId },
      select: { status: true, dueAt: true, dueChangedByUserAt: true },
    });
    if (t?.status === 'OPEN' && t.dueChangedByUserAt && t.dueAt > now) dates.push(t.dueAt);
  }
  return dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null;
}

/** Holat o'zgarishi (kutish, davom etish) — mijoz qulfi ostida, holat qulf ichida tekshiriladi. */
async function updateChain(
  c: ChainRow,
  expect: { status: ChainRow['status']; step: number; anchorAt: Date },
  data: Prisma.FollowUpChainUpdateInput,
): Promise<boolean> {
  return transaction(async (tx) => {
    await lockAutomationClient(tx, c.clientId);
    const cur = await tx.followUpChain.findUnique({ where: { id: c.id } });
    if (
      !cur ||
      cur.status !== expect.status ||
      cur.step !== expect.step ||
      cur.anchorAt.getTime() !== expect.anchorAt.getTime()
    ) {
      return false;
    }
    const next = await tx.followUpChain.update({ where: { id: c.id }, data });
    await chainChanged(tx, next, 'RETAIL');
    return true;
  });
}

const stepCode = (n: number, call: boolean) => `task.auto.follow_up_${n}${call ? '_call' : ''}`;

/** Bitta zanjir: kutish, to'xtash sabablari yoki navbatdagi qadam. */
async function processChain(chainId: string, ctx: RuleContext<P>): Promise<void> {
  const c = await prisma.followUpChain.findUnique({ where: { id: chainId } });
  if (!c || !ACTIVE.includes(c.status)) return;
  const now = ctx.now;
  const p = ctx.params;
  const s = await loadSubject(c.clientId);
  const excl = exclusionOf(s);
  if (excl || s?.client.segment !== 'RETAIL') {
    ctx.countSkip(excl ?? 'WHOLESALE');
    if (!ctx.preview && !ctx.rule.dryRun) await stopChains({ dealId: c.dealId }, 'CLIENT_EXCLUDED');
    return;
  }
  const deal = await loadDeal(c.dealId);
  if (!deal || deal.status !== 'OPEN' || deal.stageRole !== 'FOLLOW_UP') {
    ctx.countSkip('DEAL_NOT_OPEN');
    if (!ctx.preview && !ctx.rule.dryRun) {
      await stopChains(
        { dealId: c.dealId },
        'LEFT_STAGE',
        deal && deal.status !== 'OPEN' ? 'DEAL_CLOSED' : 'CHAIN_STOPPED',
      );
    }
    return;
  }
  const wait = await waitUntilOf(c, now);
  if (wait) {
    ctx.countSkip('PAUSED');
    if (ctx.preview || ctx.rule.dryRun) return;
    // Kutish (6.6.3): `WAITING`, `nextStepAt = waitUntil`.
    await updateChain(
      c,
      { status: c.status, step: c.step, anchorAt: c.anchorAt },
      { status: 'WAITING', waitUntil: wait, nextStepAt: wait },
    );
    return;
  }
  if (c.status === 'WAITING') {
    // Kutish tugadi: 2 kun hisobi shu paytdan qaytadan.
    const anchor = c.waitUntil ?? now;
    if (ctx.preview || ctx.rule.dryRun) return;
    await updateChain(
      c,
      { status: 'WAITING', step: c.step, anchorAt: c.anchorAt },
      {
        status: 'ACTIVE',
        step: 0,
        anchorAt: anchor,
        waitUntil: null,
        nextStepAt: firstStepAt(anchor, p, ctx.tz),
      },
    );
    return;
  }
  const step = c.step + 1;
  const last = step > p.days;
  const hasPhone = (s?.phones.length ?? 0) > 0;
  await ctx.fire(
    {
      // `anchorAt` kutishdan keyin zanjir qaytadan boshlanganda qadamlarni ajratadi (qaror).
      dedupeKey: `${c.id}.${c.anchorAt.toISOString()}.${step}`,
      action: last ? 'CLOSE' : 'TASK',
      clientId: c.clientId,
      dealId: c.dealId,
      step,
      data: { chainId: c.id },
      detail: last ? 'chain.lose' : stepCode(step, hasPhone),
    },
    async (tx, firingId) => {
      if (last) {
        if (c.currentTaskId)
          await closeAutoTask({ taskId: c.currentTaskId }, 'DEAL_CLOSED', { tx });
        await loseDeal(
          c.dealId,
          { reasonCode: 'NO_ANSWER', commentCode: 'auto_follow_up_2d' },
          { type: 'SYSTEM', ruleKey: CHAIN_KEY, reasonCode: 'chain.lost' },
          { tx },
        );
        const done = await tx.followUpChain.update({
          where: { id: c.id },
          data: { status: 'DONE', step, currentTaskId: null },
        });
        await chainChanged(tx, done, 'RETAIL');
        return { dealId: c.dealId };
      }
      if (c.currentTaskId) {
        await closeAutoTask({ taskId: c.currentTaskId }, 'CHAIN_NEXT_STEP', { tx });
      }
      const r = await upsertAutoTask(
        {
          clientId: c.clientId,
          dealId: c.dealId,
          kind: 'CHAIN_STEP',
          dueAt: clock.now(),
          line: { code: stepCode(step, hasPhone), params: { step, total: p.days } },
          actorType: 'SYSTEM',
          ...(hasPhone ? { closeOnlyByCall: true } : {}),
          source: { ruleKey: CHAIN_KEY, firingId },
        },
        { tx },
      );
      const next = await tx.followUpChain.update({
        where: { id: c.id },
        data: {
          step,
          currentTaskId: r.task?.id ?? null,
          nextStepAt: tomorrowAt(p.stepTime, clock.now(), ctx.tz),
        },
      });
      await chainChanged(tx, next, 'RETAIL');
      return r.task
        ? { taskId: r.task.id }
        : { status: 'SKIPPED', reason: r.skipReason === 'NO_OWNER' ? 'NO_OWNER' : 'STATE_CHANGED' };
    },
    async (tx) => {
      // Qulf ichida: zanjir hali shu holatda (boshqa worker yoki hodisa o'zgartirmagan).
      const cur = await tx.followUpChain.findUnique({ where: { id: c.id } });
      if (
        !cur ||
        cur.status !== 'ACTIVE' ||
        cur.step !== c.step ||
        cur.anchorAt.getTime() !== c.anchorAt.getTime() ||
        cur.nextStepAt > clock.now()
      ) {
        return { retryAt: clock.now() };
      }
      // Oxirgi qadam murojaatni yopadi: qator qulfi ostida qayta o'qiladi (xodim bilan poyga).
      if (step > p.days) await lockClientDeal(tx, c.clientId, c.dealId);
      const d = await loadDeal(c.dealId, tx);
      if (!d || d.status !== 'OPEN' || d.stageRole !== 'FOLLOW_UP') return { retryAt: clock.now() };
      return null;
    },
  );
}

export const rule: RuleDefinition<P> = {
  ...base('follow_up_chain'),
  stageRoles: [{ segment: 'RETAIL', role: 'FOLLOW_UP' }],
  loadParams: () => getSetting('automation.followUpChain'),
  listens: [
    listen<'deal.stage_changed', P>('deal.stage_changed', async (e, ctx) => {
      if (e.toRole === 'FOLLOW_UP') await onEnteredFollowUp(e.dealId, ctx);
      else await stopChains({ dealId: e.dealId }, 'LEFT_STAGE');
    }),
    listen<'deal.closed', P>('deal.closed', async (e) => {
      await stopChains({ dealId: e.dealId }, 'LEFT_STAGE', 'DEAL_CLOSED');
    }),
    listen<'message.received', P>('message.received', async (e) => {
      await stopChains({ clientId: e.clientId }, 'CLIENT_RESPONDED');
    }),
    listen<'call.completed', P>('call.completed', async (e) => {
      if (e.talkSec > 0) await stopChains({ clientId: e.clientId }, 'CLIENT_RESPONDED');
    }),
    listen<'client.updated', P>('client.updated', async (e) => {
      if (!e.fields.includes('isBlocked')) return;
      const c = await prisma.client.findUnique({
        where: { id: e.clientId },
        select: { isBlocked: true },
      });
      if (c?.isBlocked) await stopChains({ clientId: e.clientId }, 'CLIENT_EXCLUDED');
    }),
    listen<'client.trashed', P>('client.trashed', async (e) => {
      await stopChains({ clientIds: e.clientIds }, 'CLIENT_EXCLUDED');
    }),
    listen<'client.segment_moved', P>('client.segment_moved', async (e) => {
      if (e.to !== 'RETAIL') await stopChains({ clientId: e.clientId }, 'CLIENT_EXCLUDED');
    }),
    listen<'task.updated', P>('task.updated', async (e, ctx) => {
      // Xodim zanjir vazifasining sanasini surdi → kutish (`WAITING`).
      if (!e.byUser || !e.changes.dueAt) return;
      const c = await prisma.followUpChain.findFirst({
        where: { currentTaskId: e.taskId, status: { in: ACTIVE } },
      });
      if (!c) return;
      const due = new Date(e.changes.dueAt);
      if (due <= ctx.now || ctx.rule.dryRun) return;
      await updateChain(
        c,
        { status: c.status, step: c.step, anchorAt: c.anchorAt },
        { status: 'WAITING', waitUntil: due, nextStepAt: due },
      );
    }),
  ],
  schedule: { every: 60_000 },
  /** DUE_SCAN (6.4.2): vaqti kelgan zanjirlar, `LIMIT batchSize`, qolgani keyingi daqiqada. */
  async run(ctx) {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "FollowUpChain"
      WHERE status IN ('ACTIVE', 'WAITING') AND "nextStepAt" <= ${ctx.now}
      ORDER BY "nextStepAt", id LIMIT ${ctx.params.batchSize}`;
    ctx.count('scanned', rows.length);
    for (const r of rows) {
      try {
        await processChain(r.id, ctx);
      } catch {
        ctx.count('failed');
      }
    }
  },
};

/**
 * Qoida o'chirilsa faol zanjirlar `RULE_DISABLED` (6.6.3). Qoida o'chiq bo'lganda ham ishlashi
 * kerak, shuning uchun `listens` emas — umumiy hodisa ishlovchisi.
 */
onAutomationEvent('automation.rule_changed', async (e) => {
  if (e.key === CHAIN_KEY && !e.enabled) await stopChains({ all: true }, 'RULE_DISABLED');
});
