import { SEGMENTS, type Segment, type SettingValue } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';
import { addDays, zonedTimeToUtc } from '../../../lib/time.js';
import { getLeadsDayStats } from '../../deals/deals.service.js';
import { crossSell, orders } from '../../sales/sales.contract.js';
import { getSetting } from '../../settings/settings.service.js';
import { getTask } from '../../tasks/auto.service.js';
import { listSegmentStaff } from '../../users/users.service.js';
import { tg } from '../engine/common.js';
import type { RuleDefinition } from '../engine/registry.js';
import { admins, userNames } from '../engine/subject.js';
import { base } from './_base.js';
import { collectSections, inWindow, plain, REPORT_CRON, today } from './_reports.js';

/**
 * 6.6.17 a) `daily_summary` — «📋 Kun yakuni»: `dailySummaryAt` (19:30) — 23:59 oynasida har
 * 5 daqiqada, kuniga bir marta (`{mahalliySana}`). Kimga: ADMINS. Matnni 9-modul chizadi.
 */

type P = SettingValue<'automation.reports'>;
const KEY = 'daily_summary';

function dayBounds(date: string, tz: string) {
  return {
    from: zonedTimeToUtc(date, '00:00', tz),
    to: zonedTimeToUtc(addDays(date, 1), '00:00', tz),
  };
}

/** Javobsizlar (6.6.17): o'chirilgan, bloklangan, yashirin karta sanalmaydi; faol murojaatli. */
async function unanswered(segment: Segment, from: Date, to: Date) {
  const rows = await prisma.$queryRaw<Array<{ today: number; total: number }>>`
    SELECT count(*) FILTER (WHERE s."awaitingSince" >= ${from} AND s."awaitingSince" < ${to})::int AS today,
      count(*)::int AS total
    FROM "AutomationClientState" s JOIN "Client" c ON c.id = s."clientId"
    WHERE s.segment = ${segment}::"Segment" AND s."awaitingSince" IS NOT NULL
      AND s."awaitingSince" < ${to}
      AND c."deletedAt" IS NULL AND NOT c."isBlocked" AND NOT c."isHiddenNumberBucket"
      AND EXISTS (SELECT 1 FROM "Deal" d WHERE d."clientId" = c.id
        AND d.status IN ('UNSORTED', 'OPEN'))`;
  return rows[0] ?? { today: 0, total: 0 };
}

/** Lid nazorati: forma arizalari va «Qayta aloqa» vazifalari (faqat qoidalar yoqiq bo'lsa). */
async function leadControl(from: Date, to: Date) {
  const rules = await prisma.automationRule.findMany({
    where: { key: { in: ['form_signal', 'follow_up_chain'] }, enabled: true },
    select: { key: true },
  });
  if (!rules.length) return null;
  const forms = await prisma.ruleFiring.findMany({
    where: {
      ruleKey: 'form_signal',
      action: 'TASK',
      status: 'DONE',
      firedAt: { gte: from, lt: to },
      NOT: { dedupeKey: { startsWith: 'dry.' } },
    },
    select: { clientId: true, data: true },
  });
  let called = 0;
  if (forms.length) {
    const states = new Map(
      (
        await prisma.automationClientState.findMany({
          where: { clientId: { in: forms.map((f) => f.clientId!).filter(Boolean) } },
          select: { clientId: true, lastCallAttemptAt: true, lastCallTalkAt: true },
        })
      ).map((s) => [s.clientId, s]),
    );
    for (const f of forms) {
      const at = (f.data as { submittedAt?: string }).submittedAt;
      const s = f.clientId ? states.get(f.clientId) : undefined;
      const since = at ? new Date(at) : from;
      if (
        s &&
        ((s.lastCallAttemptAt && s.lastCallAttemptAt >= since) ||
          (s.lastCallTalkAt && s.lastCallTalkAt >= since))
      ) {
        called += 1;
      }
    }
  }
  const within5 = await prisma.ruleFiring.count({
    where: {
      ruleKey: 'form_signal',
      dedupeKey: { endsWith: '.5m' },
      firedAt: { gte: from, lt: to },
      data: { path: ['calledWithin5m'], equals: true },
    },
  });
  const chainTasks = await prisma.ruleFiring.findMany({
    where: {
      ruleKey: 'follow_up_chain',
      action: 'TASK',
      status: 'DONE',
      firedAt: { gte: from, lt: to },
      taskId: { not: null },
    },
    select: { taskId: true },
  });
  let open = 0;
  for (const t of chainTasks) {
    const task = await getTask(t.taskId!);
    if (task?.status === 'OPEN') open += 1;
  }
  return {
    forms: forms.length,
    called,
    calledWithin5m: within5,
    followUpTasks: chainTasks.length,
    followUpOpen: open,
  };
}

/** Xodimlar: sotuv soni va summasi (4-modul), qo'shib sotish X/Y (4.14.6). */
async function employees(date: string) {
  const sales = new Map<string, { count: number; sum: number }>();
  const cross = new Map<string, { withOffer: number; orders: number }>();
  const ids = new Set<string>();
  for (const segment of SEGMENTS) {
    for (const u of await listSegmentStaff(segment)) ids.add(u.id);
    for (const r of (await orders.salesDayStats({ segment, date })).bySeller) {
      if (!r.sellerId) continue;
      ids.add(r.sellerId);
      const x = sales.get(r.sellerId) ?? { count: 0, sum: 0 };
      x.count += r.count;
      x.sum += Number(r.sumUzs);
      sales.set(r.sellerId, x);
    }
    for (const r of await crossSell.dailyStats({ from: date, to: date, segment })) {
      ids.add(r.sellerId);
      const x = cross.get(r.sellerId) ?? { withOffer: 0, orders: 0 };
      x.withOffer += r.ordersWithOffer;
      x.orders += r.orders;
      cross.set(r.sellerId, x);
    }
  }
  const names = await userNames([...ids]);
  return [...ids]
    .map((userId) => ({
      userId,
      name: names.get(userId) ?? '',
      salesCount: sales.get(userId)?.count ?? 0,
      salesSumUzs: (sales.get(userId)?.sum ?? 0).toFixed(2),
      crossSell: cross.get(userId) ?? { withOffer: 0, orders: 0 },
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function buildDailySummary(date: string, tz: string) {
  const { from, to } = dayBounds(date, tz);
  const leads: Record<string, unknown> = {};
  const unans: Record<string, unknown> = {};
  for (const segment of SEGMENTS) {
    leads[segment] = await getLeadsDayStats({ segment, date });
    unans[segment] = await unanswered(segment, from, to);
  }
  return plain({
    date,
    leads,
    unanswered: unans,
    leadControl: await leadControl(from, to),
    employees: await employees(date),
    sections: await collectSections('daily_summary', { date }),
  }) as Record<string, unknown>;
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.reports'),
  schedule: { cron: REPORT_CRON },
  async run(ctx) {
    if (!inWindow(ctx, { start: ctx.params.dailySummaryAt, end: '23:59' })) return;
    const date = today(ctx);
    const done = await prisma.ruleFiring.findUnique({
      where: {
        ruleKey_dedupeKey: { ruleKey: KEY, dedupeKey: ctx.rule.dryRun ? `dry.${date}` : date },
      },
      select: { id: true },
    });
    if (done) return;
    const to = await admins();
    if (!to.length) {
      ctx.countSkip('NO_RECIPIENTS');
      return;
    }
    ctx.count('scanned');
    const payload = await buildDailySummary(date, ctx.tz);
    await ctx.fire(
      { dedupeKey: date, action: 'REPORT', recipientIds: to, data: payload, detail: date },
      async (tx, firingId) => {
        await tg(
          to,
          { code: 'automation.daily_summary', params: payload },
          { tx, dedupeKey: `${KEY}.${firingId}` },
        );
        return { recipientIds: to };
      },
    );
  },
};
