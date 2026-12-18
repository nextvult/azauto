import type { Job } from 'bullmq';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { backupConfig } from './backup.config.js';
import { runBackup, type BackupKindT } from './backup.service.js';

/** `backup` navbati (7.12): jadval bo'yicha faqat `BACKUP_ENABLED`, qo'lda har doim. */

export async function scheduleBackup(): Promise<void> {
  const q = getQueue(QUEUES.backup);
  if (backupConfig.enabled) {
    await q.upsertJobScheduler(
      'backup-scheduled',
      { every: backupConfig.intervalMinutes * 60_000 },
      { name: 'backup:run', data: { kind: 'SCHEDULED' }, opts: { attempts: 1 } },
    );
  } else {
    await q.removeJobScheduler('backup-scheduled');
  }
}

export async function processBackup(job: Job): Promise<unknown> {
  if (job.name !== 'backup:run') {
    logger.warn({ name: job.name }, "noma'lum backup job");
    return null;
  }
  const d = job.data as { kind?: BackupKindT; runId?: string; requestedById?: string };
  try {
    return await runBackup({
      kind: d.kind ?? 'SCHEDULED',
      runId: d.runId,
      requestedById: d.requestedById ?? null,
    });
  } catch (err) {
    // Boshqa nusxa (cron yoki ikkinchi konteyner) ishlayapti: bu ish o'tkazib yuboriladi.
    if (err instanceof AppError && err.code === 'BACKUP_ALREADY_RUNNING') return { skipped: true };
    throw err;
  }
}
