import type { SettingValue } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';
import { getSetting } from '../../settings/settings.service.js';
import { listTasksForDigest } from '../../tasks/auto.service.js';
import { getBasicUsers, listActiveWithPermission } from '../../users/users.service.js';
import { tg } from '../engine/common.js';
import type { RuleDefinition } from '../engine/registry.js';
import { base } from './_base.js';
import { collectSections, inWindow, plain, REPORT_CRON, today } from './_reports.js';

/**
 * 6.6.17 b) `morning_plan` — «☀️ Xayrli tong»: `morningPlanWindow` (09:00–11:00) oynasida,
 * `automation.personalReports` egalariga, har biriga alohida, kuniga bir marta
 * (`{userId}.{mahalliySana}`). Bo'limlar: `plan`, `weekCompare` (7), `strategy` (9);
 * `tasks`, `awaiting` — 6-modul o'zi (3-modul `listTasksForDigest`, proyeksiya).
 * `strategy` bo'lmasa (AI yo'q) — `reports.fallbackTips` (xodim tilida).
 */

type P = SettingValue<'automation.reports'>;
const KEY = 'morning_plan';

async function awaitingOf(userId: string, now: Date) {
  const rows = await prisma.$queryRaw<
    Array<{ clientId: string; name: string; awaitingSince: Date; channel: string | null }>
  >`
    SELECT s."clientId", c.name, s."awaitingSince", s."lastInboundChannel"::text AS channel
    FROM "AutomationClientState" s JOIN "Client" c ON c.id = s."clientId"
    WHERE c."ownerId" = ${userId}::uuid AND s."awaitingSince" IS NOT NULL
      AND c."deletedAt" IS NULL AND NOT c."isBlocked" AND NOT c."isHiddenNumberBucket"
    ORDER BY s."awaitingSince" LIMIT 5`;
  return rows.map((r) => ({
    clientId: r.clientId,
    name: r.name,
    waitingMinutes: Math.max(0, Math.floor((now.getTime() - r.awaitingSince.getTime()) / 60_000)),
    channel: r.channel,
  }));
}

export async function buildMorningPlan(
  userId: string,
  locale: string,
  date: string,
  now: Date,
  p: P,
) {
  const tasks = await listTasksForDigest(userId, { today: 8, overdue: 5 }, now);
  const brief = (t: { id: string; clientName: string; dueAt: Date }) => ({
    taskId: t.id,
    clientName: t.clientName,
    dueAt: t.dueAt.toISOString(),
  });
  const sections = await collectSections('morning_plan', { date, userId });
  const tips = locale === 'ru' ? p.fallbackTips.ru : p.fallbackTips.uz;
  return plain({
    date,
    userId,
    isMonday: new Date(`${date}T12:00:00Z`).getUTCDay() === 1,
    tasks: { today: tasks.today.map(brief), overdue: tasks.overdue.map(brief) },
    awaiting: await awaitingOf(userId, now),
    fallbackTips: sections.strategy === undefined ? tips : null,
    sections,
  }) as Record<string, unknown>;
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.reports'),
  schedule: { cron: REPORT_CRON },
  async run(ctx) {
    if (!inWindow(ctx, ctx.params.morningPlanWindow)) return;
    const date = today(ctx);
    const users = await listActiveWithPermission('automation.personalReports');
    if (!users.length) return;
    const prefix = ctx.rule.dryRun ? 'dry.' : '';
    const done = new Set(
      (
        await prisma.ruleFiring.findMany({
          where: {
            ruleKey: KEY,
            dedupeKey: { in: users.map((u) => `${prefix}${u.id}.${date}`) },
          },
          select: { dedupeKey: true },
        })
      ).map((f) => f.dedupeKey),
    );
    const locales = new Map(
      (await getBasicUsers(users.map((u) => u.id))).map((u) => [u.id, u.locale]),
    );
    for (const u of users) {
      if (done.has(`${prefix}${u.id}.${date}`)) continue;
      ctx.count('scanned');
      const payload = await buildMorningPlan(
        u.id,
        locales.get(u.id) ?? 'uz',
        date,
        ctx.now,
        ctx.params,
      );
      await ctx.fire(
        {
          dedupeKey: `${u.id}.${date}`,
          action: 'REPORT',
          recipientIds: [u.id],
          data: payload,
          detail: u.id,
        },
        async (tx, firingId) => {
          await tg(
            [u.id],
            { code: 'automation.morning_plan', params: payload },
            { tx, dedupeKey: `${KEY}.${firingId}` },
          );
          return { recipientIds: [u.id] };
        },
      );
    }
  },
};
