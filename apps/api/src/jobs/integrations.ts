import type { Job, Worker } from 'bullmq';
import { logger } from '../lib/logger.js';
import { createWorker, getQueue, QUEUES } from '../lib/queue.js';
import { getIntegrationJob, listIntegrationJobs } from '../modules/integrations/core/registry.js';
import {
  inboxBackoff,
  processInboxJob,
  requeueStaleInbox,
} from '../modules/integrations/core/webhook.js';
import { runIntegrationsCleanup } from '../modules/integrations/index.js';

/** 9-modul fon ishlari: webhook inbox (9.2.3), davriy ishlar registri, tozalash (9.21). */

export const INTEGRATION_CORE_JOBS = {
  inboxSweep: '9.inbox.sweep',
  cleanup: '9.cleanup',
} as const;

export async function scheduleIntegrations(): Promise<void> {
  const q = getQueue(QUEUES.integrations);
  await q.upsertJobScheduler(
    INTEGRATION_CORE_JOBS.inboxSweep,
    { every: 60_000 },
    { name: INTEGRATION_CORE_JOBS.inboxSweep },
  );
  await q.upsertJobScheduler(
    INTEGRATION_CORE_JOBS.cleanup,
    { every: 24 * 3600_000 },
    { name: INTEGRATION_CORE_JOBS.cleanup },
  );
  for (const def of listIntegrationJobs()) {
    if (def.everyMs)
      await q.upsertJobScheduler(def.name, { every: def.everyMs }, { name: def.name });
  }
}

/** Ishni nomi bo'yicha navbatga qo'yish (hodisa yoki qo'lda). */
export async function enqueueIntegrationJob(
  name: string,
  data: Record<string, unknown> = {},
  opts: { jobId?: string; delay?: number } = {},
): Promise<void> {
  const def = getIntegrationJob(name);
  await getQueue(QUEUES.integrations).add(name, data, {
    ...(opts.jobId ? { jobId: opts.jobId } : {}),
    ...(opts.delay ? { delay: opts.delay } : {}),
    attempts: def?.attempts ?? 3,
    backoff: { type: 'exponential', delay: 5_000 },
  });
}

export async function processIntegrations(job: Job): Promise<unknown> {
  switch (job.name) {
    case INTEGRATION_CORE_JOBS.inboxSweep:
      return { requeued: await requeueStaleInbox() };
    case INTEGRATION_CORE_JOBS.cleanup:
      return runIntegrationsCleanup();
    default: {
      const def = getIntegrationJob(job.name);
      if (!def) {
        logger.warn({ name: job.name }, "noma'lum integrations job");
        return null;
      }
      const attempts = job.opts.attempts ?? 1;
      return def.handler((job.data ?? {}) as Record<string, unknown>, {
        attemptsMade: job.attemptsMade,
        final: job.attemptsMade + 1 >= attempts,
      });
    }
  }
}

export function startIntegrationWorkers(): Worker[] {
  return [
    createWorker(QUEUES.integrationsInbound, processInboxJob, {
      concurrency: 10,
      settings: { backoffStrategy: (attemptsMade: number) => inboxBackoff(attemptsMade) },
    }),
    createWorker(QUEUES.integrations, processIntegrations, { concurrency: 4 }),
  ];
}
