import type { FiringReason, SettingValue } from '@azauto/shared';
import { Prisma, prisma, type Tx } from '../../../lib/prisma.js';
import { tomorrowAt } from '../../../lib/time.js';
import { changeDealStage } from '../../deals/deals.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { upsertAutoTask } from '../../tasks/auto.service.js';
import { isWorkTime, nextWorkOpen, stageByRole } from '../engine/common.js';
import { isManualAuthor } from '../engine/projection.js';
import { listen, type RuleContext, type RuleDefinition } from '../engine/registry.js';
import { clock } from '../engine/state.js';
import { exclusionOf, loadDeal, loadSubject, pauseUntil } from '../engine/subject.js';
import { CHAIN_KEY, startChainTx } from './_chain.js';
import { queueOverdueAlert } from './_overdue.js';
import { base } from './_base.js';

/**
 * 6.6.2 `silence_15min` — 15 daqiqa qoidasi. Xodim qo'lda yozgan har xabarga DELAYED job
 * (`{clientId}.{messageId}`, `at + minutes`); RECONCILE 15 daqiqada (Redis yo'qotsa ham).
 * Jimlik raqami `RuleFiring`dan sanaladi (6.4.5): mijoz yozsa yoki gaplashilsa hisob noldan.
 */

type P = SettingValue<'automation.silence'>;
const KEY = 'silence_15min';
const DAY = 86_400_000;

interface JobData {
  clientId: string;
  messageId: string;
  at: string;
}

const dedupeOf = (clientId: string, messageId: string) => `${clientId}.${messageId}`;

/** Yangi tartib (lid zanjiri): `follow_up_chain` yoqiq va `deal.createdAt ≥ enabledAt`. */
async function chainOrder(dealCreatedAt: Date, db: Tx | typeof prisma): Promise<boolean> {
  const r = await db.automationRule.findUnique({
    where: { key: CHAIN_KEY },
    select: { enabled: true, enabledAt: true },
  });
  return !!r?.enabled && !!r.enabledAt && dealCreatedAt >= r.enabledAt;
}

/** Qulf ichida qayta tekshiriladigan shartlar (3, 4, 5-band va istisnolar). */
async function check(
  d: JobData,
  now: Date,
  db: Tx | typeof prisma,
): Promise<{ skip: FiringReason } | { dealId: string; dealCreatedAt: Date; stageId: string }> {
  const at = new Date(d.at);
  const s = await loadSubject(d.clientId, db);
  const excl = exclusionOf(s);
  if (excl) return { skip: excl };
  if (s!.client.segment !== 'RETAIL') return { skip: 'WHOLESALE' };
  const st = s!.state;
  if (!st || st.lastManualOutboundMessageId !== d.messageId) return { skip: 'SUPERSEDED' };
  if (
    (st.lastInboundAt && st.lastInboundAt >= at) ||
    (st.lastCallTalkAt && st.lastCallTalkAt >= at)
  ) {
    return { skip: 'REPLIED' };
  }
  const deal = s!.deal;
  if (!deal || deal.status === 'SPAM') return { skip: 'DEAL_NOT_OPEN' };
  if (deal.status === 'UNSORTED') return { skip: 'DEAL_UNSORTED' };
  if (deal.status !== 'OPEN' || !deal.stageId) return { skip: 'DEAL_NOT_OPEN' };
  if (s!.client.pausedUntil && s!.client.pausedUntil > now) return { skip: 'PAUSED' };
  if (await pauseUntil(s!, now, db)) return { skip: 'FUTURE_TASK' };
  return { dealId: deal.id, dealCreatedAt: deal.createdAt, stageId: deal.stageId };
}

/** Jimlik raqami: `max(lastInboundAt, lastCallTalkAt, deal.createdAt)` dan keyingi `DONE`lar + 1. */
async function silenceNumber(
  tx: Tx,
  clientId: string,
  dealId: string,
  dealCreatedAt: Date,
  firingId: string,
): Promise<number> {
  const st = await tx.automationClientState.findUnique({
    where: { clientId },
    select: { lastInboundAt: true, lastCallTalkAt: true },
  });
  const since = [st?.lastInboundAt, st?.lastCallTalkAt, dealCreatedAt]
    .filter((x): x is Date => !!x)
    .reduce((a, b) => (b > a ? b : a));
  const n = await tx.ruleFiring.count({
    // Joriy firing ham `DONE` bilan yozilgan (harakatdan oldin) — u sanalmaydi.
    where: { ruleKey: KEY, dealId, status: 'DONE', firedAt: { gt: since }, id: { not: firingId } },
  });
  return n + 1;
}

async function evaluate(d: JobData, ctx: RuleContext<P>) {
  const now = ctx.now;
  if (!(await isWorkTime(now, ctx.tz))) return { rescheduleAt: await nextWorkOpen(now, ctx.tz) };
  const at = new Date(d.at);
  const spec = { dedupeKey: dedupeOf(d.clientId, d.messageId), clientId: d.clientId };
  if (at.getTime() < now.getTime() - ctx.params.lookbackDays * DAY) {
    await ctx.skip({ ...spec, action: 'TASK' }, 'EXPIRED');
    return;
  }
  if (!ctx.rule.enabledAt || at < ctx.rule.enabledAt) {
    await ctx.skip({ ...spec, action: 'TASK' }, 'BEFORE_ENABLED');
    return;
  }
  const pre = await check(d, now, prisma);
  if ('skip' in pre) {
    await ctx.skip({ ...spec, action: 'TASK' }, pre.skip);
    return;
  }
  let created: { id: string; dueAt: Date } | null = null;
  const out = await ctx.fire(
    {
      ...spec,
      action: 'TASK',
      dealId: pre.dealId,
      data: { messageId: d.messageId, at: d.at },
      detail: 'silence',
    },
    async (tx, firingId) => {
      const c = await check(d, clock.now(), tx);
      if ('skip' in c) return { status: 'SKIPPED', reason: c.skip };
      const n = await silenceNumber(tx, d.clientId, c.dealId, c.dealCreatedAt, firingId);
      const chain = await chainOrder(c.dealCreatedAt, tx);
      const t = clock.now();
      const s = (await loadSubject(d.clientId, tx))!;
      const ownerId = s.client.ownerId ?? s.state?.lastManualOutboundUserId ?? undefined;
      const task = async (kind: string, code: string, dueAt: Date) => {
        const r = await upsertAutoTask(
          {
            clientId: d.clientId,
            dealId: c.dealId,
            kind,
            dueAt,
            line: { code, params: { n } },
            actorType: 'SYSTEM',
            ...(ownerId ? { ownerId } : {}),
            source: { ruleKey: KEY, firingId },
          },
          { tx },
        );
        if (r.task && r.action !== 'SKIPPED') created = { id: r.task.id, dueAt: r.task.dueAt };
        return r;
      };
      const toFollowUp = async (reasonCode: string) => {
        const fu = await stageByRole('RETAIL', 'FOLLOW_UP');
        if (!fu) return 'MISSING' as const;
        const r = await changeDealStage(
          c.dealId,
          { stageId: fu.id, expectedFromStageId: c.stageId },
          { type: 'SYSTEM', ruleKey: KEY, reasonCode },
          { tx },
        );
        return r.result;
      };
      const step = Math.min(n, chain ? 4 : 3);
      if (!chain) {
        if (n === 1) {
          const r = await task('SILENCE_1', 'task.auto.silence_1', t);
          return { taskId: r.task?.id ?? null, data: { n, order: 'OLD' } };
        }
        if (n === 2) {
          // `FOLLOW_UP` roli yo'q bo'lsa bosqich o'zgarmaydi, faqat vazifa (panelda ogohlantirish).
          const moved = await toFollowUp('silence.second');
          if (moved === 'STATE_CHANGED') return { status: 'SKIPPED', reason: 'STATE_CHANGED' };
          const nextDue = await getSetting('automation.nextDayDueTime');
          const r = await task('SILENCE_2', 'task.auto.silence_2', tomorrowAt(nextDue, t, ctx.tz));
          return {
            taskId: r.task?.id ?? null,
            data: {
              n,
              order: 'OLD',
              ...(moved === 'MISSING' ? { notice: 'STAGE_ROLE_MISSING' } : {}),
            },
          };
        }
        const r = await task('SILENCE_3', 'task.auto.silence_3', t);
        return { taskId: r.task?.id ?? null, data: { n, order: 'OLD' } };
      }
      if (n === 1 || n === 2) {
        const r = await task(
          n === 1 ? 'SILENCE_1' : 'SILENCE_2',
          `task.auto.silence_${n}_chain`,
          t,
        );
        return { taskId: r.task?.id ?? null, data: { n, order: 'CHAIN' } };
      }
      if (step >= 4) return { status: 'SKIPPED', reason: 'CHAIN_ACTIVE' };
      // 3-jimlik (yangi tartib): `FOLLOW_UP`, vazifasiz → zanjir (6.6.3).
      const deal = await loadDeal(c.dealId, tx);
      if (deal?.stageRole === 'FOLLOW_UP') {
        const p = await getSetting('automation.followUpChain');
        await startChainTx(tx, { dealId: c.dealId, clientId: d.clientId, enteredAt: t }, p, ctx.tz);
        return { data: { n, order: 'CHAIN', chain: 'RESTARTED' } };
      }
      const moved = await toFollowUp('chain.third_silence');
      if (moved === 'MISSING') return { status: 'SKIPPED', reason: 'STAGE_ROLE_MISSING' };
      if (moved === 'STATE_CHANGED') return { status: 'SKIPPED', reason: 'STATE_CHANGED' };
      return { data: { n, order: 'CHAIN' } };
    },
  );
  // Yaratilgan vazifa uchun `overdue_task_alert` (6.6.8) — tranzaksiyadan keyin.
  const c = created as { id: string; dueAt: Date } | null;
  if (out.status === 'DONE' && c) await queueOverdueAlert(c.id, c.dueAt);
  return undefined;
}

export const rule: RuleDefinition<P> = {
  ...base('silence_15min'),
  stageRoles: [{ segment: 'RETAIL', role: 'FOLLOW_UP' }],
  loadParams: () => getSetting('automation.silence'),
  listens: [
    listen<'message.sent', P>('message.sent', async (e, ctx) => {
      if (!isManualAuthor(e.authorType) || e.segment !== 'RETAIL') return;
      const at = new Date(e.at);
      await ctx.schedule(
        dedupeOf(e.clientId, e.messageId),
        new Date(at.getTime() + ctx.params.minutes * 60_000),
        { clientId: e.clientId, messageId: e.messageId, at: e.at },
      );
    }),
  ],
  async onJob(job, ctx) {
    const d = job.data as unknown as JobData;
    return evaluate(d, ctx);
  },
  schedule: { every: 15 * 60_000, trigger: 'RECONCILE' },
  /**
   * RECONCILE (15 daq): `lastManualOutboundAt` `[now − lookbackDays, now − minutes]`, undan keyin
   * kiruvchi va suhbat yo'q, firing yo'q → o'sha job (`jobId` bir xil — takror qo'shilmaydi).
   */
  async run(ctx) {
    const p = ctx.params;
    const from = new Date(ctx.now.getTime() - p.lookbackDays * DAY);
    const to = new Date(ctx.now.getTime() - p.minutes * 60_000);
    let cursor: Date | null = null;
    for (;;) {
      const rows: Array<{ clientId: string; messageId: string; at: Date }> = await prisma.$queryRaw`
        SELECT s."clientId", s."lastManualOutboundMessageId" AS "messageId",
          s."lastManualOutboundAt" AS at
        FROM "AutomationClientState" s
        WHERE s.segment = 'RETAIL' AND s."lastManualOutboundAt" >= ${from}
          AND s."lastManualOutboundAt" <= ${to}
          ${cursor ? Prisma.sql`AND s."lastManualOutboundAt" > ${cursor}` : Prisma.empty}
          AND s."lastManualOutboundMessageId" IS NOT NULL
          AND (s."lastInboundAt" IS NULL OR s."lastInboundAt" < s."lastManualOutboundAt")
          AND (s."lastCallTalkAt" IS NULL OR s."lastCallTalkAt" < s."lastManualOutboundAt")
          AND NOT EXISTS (SELECT 1 FROM "RuleFiring" f WHERE f."ruleKey" = ${KEY}
            AND f."dedupeKey" IN (s."clientId"::text || '.' || s."lastManualOutboundMessageId"::text,
              'dry.' || s."clientId"::text || '.' || s."lastManualOutboundMessageId"::text))
        ORDER BY s."lastManualOutboundAt" LIMIT 500`;
      ctx.count('scanned', rows.length);
      for (const r of rows) {
        await ctx.schedule(
          dedupeOf(r.clientId, r.messageId),
          new Date(r.at.getTime() + p.minutes * 60_000),
          { clientId: r.clientId, messageId: r.messageId, at: r.at.toISOString() },
        );
        ctx.count('affected');
      }
      if (rows.length < 500) break;
      cursor = rows[rows.length - 1]!.at;
    }
  },
};
