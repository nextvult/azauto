import type { Job, Worker } from 'bullmq';
import { createWorker, getQueue, QUEUES } from '../lib/queue.js';
import { cleanupImages } from '../modules/catalog/images.service.js';
import {
  CATALOG_JOBS,
  processImport,
  processTranslate,
} from '../modules/catalog/import.service.js';

/** 8-modul fon ishlari: katalog importi, mashina nomlari tarjimasi, rasm tozalash (8.9.4, 8.9.11, 8.9.12). */

export async function processCatalog(job: Job<{ id?: string }>): Promise<void> {
  if (job.name === CATALOG_JOBS.import && job.data.id) await processImport(job.data.id);
  else if (job.name === CATALOG_JOBS.translate) await processTranslate();
  else if (job.name === CATALOG_JOBS.cleanup) await cleanupImages();
}

export function startCatalogWorkers(): Worker[] {
  return [createWorker(QUEUES.catalog, processCatalog, { concurrency: 1 })];
}

/** Har 15 daqiqada tarjima, har 24 soatda rasm tozalash (7-modul ishga tushiruvchisi bo'lguncha). */
export async function scheduleCatalog(): Promise<void> {
  const q = getQueue(QUEUES.catalog);
  await q.upsertJobScheduler(
    CATALOG_JOBS.translate,
    { every: 15 * 60_000 },
    { name: CATALOG_JOBS.translate },
  );
  await q.upsertJobScheduler(
    CATALOG_JOBS.cleanup,
    { every: 24 * 3600_000 },
    { name: CATALOG_JOBS.cleanup },
  );
}
