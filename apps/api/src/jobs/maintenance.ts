import type { Job } from 'bullmq';
import { logger } from '../lib/logger.js';
import { getQueue, QUEUES } from '../lib/queue.js';
import { purgeAudit } from '../modules/audit/audit.service.js';
import { purgeOldSessions } from '../modules/auth/session.service.js';
import { getCompanyTimezone, getSetting } from '../modules/settings/settings.service.js';

export const MAINTENANCE_JOBS = {
  sessionsCleanup: 'sessions.cleanup',
  auditRetention: 'audit.retention',
} as const;

/** Kunlik jadval (kompaniya vaqt zonasida). `upsertJobScheduler` — nusxalar ko'paysa ham bitta. */
export async function scheduleMaintenance(): Promise<void> {
  const tz = await getCompanyTimezone();
  const q = getQueue(QUEUES.maintenance);
  await q.upsertJobScheduler(
    MAINTENANCE_JOBS.sessionsCleanup,
    { pattern: '0 3 * * *', tz },
    {
      name: MAINTENANCE_JOBS.sessionsCleanup,
    },
  );
  await q.upsertJobScheduler(
    MAINTENANCE_JOBS.auditRetention,
    { pattern: '30 3 * * *', tz },
    {
      name: MAINTENANCE_JOBS.auditRetention,
    },
  );
}

export async function processMaintenance(job: Job): Promise<unknown> {
  switch (job.name) {
    case MAINTENANCE_JOBS.sessionsCleanup: {
      const removed = await purgeOldSessions();
      logger.info({ removed }, 'eski sessiyalar tozalandi');
      return { removed };
    }
    case MAINTENANCE_JOBS.auditRetention: {
      const removed = await purgeAudit(await getSetting('audit.retentionDays'));
      logger.info({ removed }, 'eski audit yozuvlari tozalandi');
      return { removed };
    }
    default:
      logger.warn({ name: job.name }, "noma'lum maintenance job");
      return null;
  }
}
