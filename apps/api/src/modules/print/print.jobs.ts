import type { Job } from 'bullmq';
import { runPrintJob } from './print.service.js';

/** `print` navbati (7.12): `print:render`, `jobId = PrintJob.id`. */
export async function processPrint(job: Job): Promise<unknown> {
  return runPrintJob((job.data as { id: string }).id);
}
