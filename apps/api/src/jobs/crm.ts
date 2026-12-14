import type { Job } from 'bullmq';
import { SEGMENTS } from '@azauto/shared';
import { logger } from '../lib/logger.js';
import { getQueue, QUEUES } from '../lib/queue.js';
import { runRoundRobin } from '../modules/distribution/distribution.service.js';
import { getSetting } from '../modules/settings/settings.service.js';

export const CRM_JOBS = { distribution: 'distribution.round_robin' } as const;

/** 1.9.5: har 2 daqiqada. `upsertJobScheduler` — nusxalar ko'paysa ham bitta jadval. */
export async function scheduleCrm(): Promise<void> {
  await getQueue(QUEUES.crm).upsertJobScheduler(
    CRM_JOBS.distribution,
    { every: 120_000 },
    { name: CRM_JOBS.distribution },
  );
}

export async function processCrm(job: Job): Promise<unknown> {
  switch (job.name) {
    case CRM_JOBS.distribution: {
      const enabled = await getSetting('company.segments');
      const out: Record<string, unknown> = {};
      for (const segment of SEGMENTS.filter((s) => enabled.includes(s))) {
        const r = await runRoundRobin(segment);
        out[segment] = r;
        const total = Object.values(r.assigned).reduce((n, l) => n + l.length, 0);
        if (total || r.moved)
          logger.info({ segment, total, moved: r.moved }, 'navbat bilan taqsimlandi');
      }
      return out;
    }
    default:
      logger.warn({ name: job.name }, "noma'lum crm job");
      return null;
  }
}
