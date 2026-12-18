import { prisma } from '../../../lib/prisma.js';
import { localDate } from '../../../lib/time.js';
import { attendanceReminders } from '../../staff/staff.contract.js';
import { tg } from '../engine/common.js';
import type { RuleDefinition } from '../engine/registry.js';
import { base } from './_base.js';

/**
 * 6.6.20 `attendance_staff_not_started`: CRON har 5 daqiqada. Shartni 5-modul hisoblaydi
 * (`attendanceReminders.staffNotStarted`, har o'tishda joriy holat bo'yicha), 6-modul vaqtida
 * ishga tushiradi va takrorlamaydi (`{userId}.{mahalliySana}`). Xodim yo'q bo'lsa o'tish
 * `scanned = 0` bilan yozilmaydi (6.3.2).
 */

const KEY = 'attendance_staff_not_started';

export const rule: RuleDefinition = {
  ...base(KEY),
  schedule: { cron: '*/5 * * * *' },
  async run(ctx) {
    const all = await attendanceReminders.staffNotStarted(ctx.now);
    const date = localDate(ctx.now, ctx.tz);
    // Bugun allaqachon yuborilganlar sanalmaydi: aks holda har 5 daqiqada `ALREADY_DONE` bilan
    // `RuleRun` yozilib, jurnal bo'sh qatorlarga to'lardi (6.3.2).
    const prefix = ctx.rule.dryRun ? 'dry.' : '';
    const done = new Set(
      (
        await prisma.ruleFiring.findMany({
          where: {
            ruleKey: KEY,
            dedupeKey: { in: all.map((x) => `${prefix}${x.userId}.${date}`) },
          },
          select: { dedupeKey: true },
        })
      ).map((f) => f.dedupeKey),
    );
    const list = all.filter((x) => !done.has(`${prefix}${x.userId}.${date}`));
    ctx.count('scanned', list.length);
    for (const x of list) {
      await ctx.fire(
        {
          dedupeKey: `${x.userId}.${date}`,
          action: 'NOTIFY',
          recipientIds: [x.userId],
          data: { scheduleStart: x.scheduleStart.toISOString() },
          detail: x.userId,
        },
        async (tx, firingId) => {
          await tg(
            [x.userId],
            {
              code: 'attendance.not_started',
              params: { scheduleStart: x.scheduleStart.toISOString() },
            },
            { tx, dedupeKey: `${KEY}.${firingId}` },
          );
          return { recipientIds: [x.userId] };
        },
      );
    }
  },
};
