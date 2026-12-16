import type { Job } from 'bullmq';
import { logger } from '../../lib/logger.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { localDate } from '../../lib/time.js';
import { getCompanyTimezone } from '../settings/settings.service.js';
import { rollupFlush, rollupRebuild, rollupReconcile, rollupScan } from './rollup.js';

/** `analytics` navbati (7.12): scan + flush, tungi tekshiruv, to'liq qayta hisoblash. */

export const ANALYTICS_JOBS = {
  scan: 'rollup:scan',
  reconcile: 'rollup:reconcile',
  rebuild: 'rollup:rebuild',
} as const;

export const RECONCILE_DAILY_DAYS = 35;
export const RECONCILE_WEEKLY_DAYS = 400;

export async function scheduleAnalytics(): Promise<void> {
  const q = getQueue(QUEUES.analytics);
  const tz = await getCompanyTimezone();
  await q.upsertJobScheduler('rollup-scan', { every: 30_000 }, { name: ANALYTICS_JOBS.scan });
  await q.upsertJobScheduler(
    'rollup-reconcile-daily',
    { pattern: '30 3 * * *', tz },
    { name: ANALYTICS_JOBS.reconcile, data: { days: RECONCILE_DAILY_DAYS } },
  );
  await q.upsertJobScheduler(
    'rollup-reconcile-weekly',
    { pattern: '0 4 * * 0', tz },
    { name: ANALYTICS_JOBS.reconcile, data: { days: RECONCILE_WEEKLY_DAYS } },
  );
}

/** Qo'lda yoki zona o'zgarganda: `jobId: 'rollup-rebuild'` — navbatda bittadan ortiq turmaydi. */
export async function enqueueRebuild(range: { from?: string; to?: string } = {}): Promise<void> {
  await getQueue(QUEUES.analytics).add(ANALYTICS_JOBS.rebuild, range, {
    jobId: 'rollup-rebuild',
    removeOnComplete: true,
    removeOnFail: true,
    attempts: 1,
  });
}

export async function processAnalytics(job: Job): Promise<unknown> {
  switch (job.name) {
    case ANALYTICS_JOBS.scan: {
      const s = await rollupScan();
      const f = await rollupFlush();
      return { ...s, ...f };
    }
    case ANALYTICS_JOBS.reconcile: {
      const days = Number((job.data as { days?: number }).days ?? RECONCILE_DAILY_DAYS);
      const tz = await getCompanyTimezone();
      logger.info({ days, today: localDate(new Date(), tz) }, 'rollup: tungi tekshiruv');
      return { days: await rollupReconcile(days) };
    }
    case ANALYTICS_JOBS.rebuild:
      return rollupRebuild(job.data as { from?: string; to?: string });
    default:
      logger.warn({ name: job.name }, "noma'lum analytics job");
      return null;
  }
}
