import type { Job } from 'bullmq';
import { logger } from '../../lib/logger.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { getSetting } from '../settings/settings.service.js';
import { runMonitor } from './monitor.service.js';

/** `monitor` navbati (7.7.4): start + 60 s, keyin har `monitor.intervalMinutes`. */

export const MONITOR_JOB = 'monitor:run';

export async function scheduleMonitor(o: { startupDelayMs?: number } = {}): Promise<void> {
  const q = getQueue(QUEUES.monitor);
  const minutes = await getSetting('monitor.intervalMinutes');
  await q.upsertJobScheduler('monitor-run', { every: minutes * 60_000 }, { name: MONITOR_JOB });
  if (o.startupDelayMs !== undefined) {
    await q.add(
      MONITOR_JOB,
      {},
      {
        jobId: 'monitor-run-start',
        delay: o.startupDelayMs,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: 1,
      },
    );
  }
}

/** «Hozir tekshirish»: doimiy `jobId` — ish navbatda yoki ketayotgan bo'lsa yangisi qo'shilmaydi. */
export async function enqueueMonitorNow(): Promise<void> {
  await getQueue(QUEUES.monitor).add(
    MONITOR_JOB,
    { manual: true },
    {
      jobId: 'monitor-run-manual',
      removeOnComplete: true,
      removeOnFail: true,
      attempts: 1,
    },
  );
}

export async function processMonitor(job: Job): Promise<unknown> {
  if (job.name !== MONITOR_JOB) {
    logger.warn({ name: job.name }, "noma'lum monitor job");
    return null;
  }
  return runMonitor();
}
