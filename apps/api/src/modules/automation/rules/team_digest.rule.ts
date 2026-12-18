import type { SettingValue } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';
import { getSetting } from '../../settings/settings.service.js';
import { attendanceReminders } from '../../staff/staff.contract.js';
import { tg } from '../engine/common.js';
import type { RuleDefinition } from '../engine/registry.js';
import { admins } from '../engine/subject.js';
import { base } from './_base.js';
import { collectSections, inWindow, plain, REPORT_CRON, today } from './_reports.js';

/**
 * 6.6.17 c) `team_digest` — «🌅 Jamoa»: `teamDigestWindow` (10:30–12:00), ADMINS, kuniga bir
 * marta (`{mahalliySana}`). `attendance` bo'limi — 5-modul `attendanceReminders.teamDigest`.
 */

type P = SettingValue<'automation.reports'>;
const KEY = 'team_digest';

export async function buildTeamDigest(date: string) {
  return plain({
    date,
    attendance: await attendanceReminders.teamDigest(date),
    sections: await collectSections('team_digest', { date }),
  }) as Record<string, unknown>;
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.reports'),
  schedule: { cron: REPORT_CRON },
  async run(ctx) {
    if (!inWindow(ctx, ctx.params.teamDigestWindow)) return;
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
    const payload = await buildTeamDigest(date);
    await ctx.fire(
      { dedupeKey: date, action: 'REPORT', recipientIds: to, data: payload, detail: date },
      async (tx, firingId) => {
        await tg(
          to,
          { code: 'automation.team_digest', params: payload },
          { tx, dedupeKey: `${KEY}.${firingId}` },
        );
        return { recipientIds: to };
      },
    );
  },
};
