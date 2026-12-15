import type { Job, Worker } from 'bullmq';
import { logger } from '../lib/logger.js';
import { createWorker, getQueue, QUEUES } from '../lib/queue.js';
import { cleanupReport } from '../lib/registries.js';
import {
  mediaBackoff,
  processInboundJob,
  processMediaJob,
} from '../modules/conversations/inbound.js';
import {
  outboundBackoff,
  processOutbound,
  requeueStuckOutbound,
} from '../modules/conversations/outbound.js';
import { purgeUnattachedFiles } from '../modules/files/files.service.js';

/** 2-modul fon ishlari (2.7.4, 2.10.4, 2.11.3, 2.11.5). */

export const CONVERSATION_JOBS = {
  outboundRecover: 'outbound.recover',
  filesUnattached: '2.files.unattached',
} as const;

export async function scheduleConversations(): Promise<void> {
  const q = getQueue(QUEUES.conversations);
  await q.upsertJobScheduler(
    CONVERSATION_JOBS.outboundRecover,
    { every: 60_000 },
    { name: CONVERSATION_JOBS.outboundRecover },
  );
  await q.upsertJobScheduler(
    CONVERSATION_JOBS.filesUnattached,
    { every: 24 * 3600_000 },
    { name: CONVERSATION_JOBS.filesUnattached },
  );
}

export async function processConversations(job: Job): Promise<unknown> {
  switch (job.name) {
    case CONVERSATION_JOBS.outboundRecover:
      return { requeued: await requeueStuckOutbound() };
    case CONVERSATION_JOBS.filesUnattached: {
      try {
        const deleted = await purgeUnattachedFiles();
        await cleanupReport(CONVERSATION_JOBS.filesUnattached, { deleted });
        return { deleted };
      } catch (err) {
        await cleanupReport(CONVERSATION_JOBS.filesUnattached, { deleted: 0, error: String(err) });
        throw err;
      }
    }
    default:
      logger.warn({ name: job.name }, "noma'lum conversations job");
      return null;
  }
}

/** Worker jarayoni (va testlar) uchun 2-modul worker'lari. */
export function startConversationWorkers(
  o: { outboundConcurrency?: number; maintenance?: boolean } = {},
): Worker[] {
  const backoffStrategy = (attemptsMade: number, type?: string) =>
    type === 'media' ? mediaBackoff(attemptsMade) : outboundBackoff(attemptsMade);
  const workers = [
    createWorker(QUEUES.inbound, processInboundJob, { concurrency: 10 }),
    createWorker(QUEUES.outbound, processOutbound, {
      concurrency: o.outboundConcurrency ?? 20,
      settings: { backoffStrategy },
    }),
    createWorker(QUEUES.media, processMediaJob, { concurrency: 5, settings: { backoffStrategy } }),
  ];
  if (o.maintenance !== false) {
    workers.push(createWorker(QUEUES.conversations, processConversations, { concurrency: 1 }));
  }
  return workers;
}
