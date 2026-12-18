import type { SettingValue } from '@azauto/shared';
import { prisma } from '../../../lib/prisma.js';
import { cleanupReport } from '../../../lib/registries.js';
import { getSetting } from '../../settings/settings.service.js';
import type { RuleDefinition } from '../engine/registry.js';
import { base } from './_base.js';

/**
 * 6.6.18 `housekeeping` (har kuni 03:30, o'chirib bo'lmaydi): `RuleRun` > `runsDays`,
 * `RuleFiring` > `firingsDays`, `STOPPED`/`DONE` zanjirlar > 90 kun — 5000 tadan o'chiriladi.
 * Natija 7-modul tozalash jurnaliga (`cleanupReport('6.housekeeping')`).
 */

type P = SettingValue<'automation.retention'>;
const KEY = 'housekeeping';
const BATCH = 5000;
const DAY = 86_400_000;
const CHAIN_KEEP_DAYS = 90;

async function deleteBatched(sql: (limit: number) => Promise<number>): Promise<number> {
  let total = 0;
  for (;;) {
    const n = await sql(BATCH);
    total += n;
    if (n < BATCH) return total;
  }
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.retention'),
  schedule: { cron: '30 3 * * *' },
  async run(ctx) {
    // Oldindan ko'rish va quruq rejim hech narsa o'chirmaydi (6.4.9: «hech narsa yozmaydi»).
    if (ctx.preview || ctx.rule.dryRun) return;
    const now = ctx.now.getTime();
    const runsBefore = new Date(now - ctx.params.runsDays * DAY);
    const firingsBefore = new Date(now - ctx.params.firingsDays * DAY);
    const chainsBefore = new Date(now - CHAIN_KEEP_DAYS * DAY);
    let deleted = 0;
    try {
      deleted += await deleteBatched(
        (limit) => prisma.$executeRaw`
          DELETE FROM "RuleRun" WHERE id IN (SELECT id FROM "RuleRun"
            WHERE "startedAt" < ${runsBefore} LIMIT ${limit})`,
      );
      deleted += await deleteBatched(
        (limit) => prisma.$executeRaw`
          DELETE FROM "RuleFiring" WHERE id IN (SELECT id FROM "RuleFiring"
            WHERE "firedAt" < ${firingsBefore} AND status <> 'BUFFERED' LIMIT ${limit})`,
      );
      deleted += await deleteBatched(
        (limit) => prisma.$executeRaw`
          DELETE FROM "FollowUpChain" WHERE id IN (SELECT id FROM "FollowUpChain"
            WHERE status IN ('STOPPED', 'DONE') AND "updatedAt" < ${chainsBefore} LIMIT ${limit})`,
      );
    } catch (err) {
      await cleanupReport('6.housekeeping', {
        deleted,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
    ctx.count('scanned', deleted);
    ctx.count('affected', deleted);
    await cleanupReport('6.housekeeping', { deleted });
  },
};
