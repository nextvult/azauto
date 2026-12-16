import type { Job, Worker } from 'bullmq';
import { closePdfBrowser } from '../lib/pdf.js';
import { createWorker, QUEUES } from '../lib/queue.js';
import { PRICELIST_JOB, processPriceListJob } from '../modules/sales/pricelists.service.js';

/** 4-modul fon ishlari (4.13.3): prays-list tayyorlash. */

export async function processSales(job: Job<{ id: string }>): Promise<void> {
  if (job.name === PRICELIST_JOB) await processPriceListJob(job.data.id);
}

export function startSalesWorkers(): Worker[] {
  const w = createWorker(QUEUES.sales, processSales, { concurrency: 2 });
  w.on('closed', () => void closePdfBrowser());
  return [w];
}
