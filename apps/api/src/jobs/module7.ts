import type { Worker } from 'bullmq';
import { env } from '../config/env.js';
import { createWorker, QUEUES } from '../lib/queue.js';
import { processAnalytics, scheduleAnalytics } from '../modules/analytics/analytics.jobs.js';
import { processBackup, scheduleBackup } from '../modules/backup/backup.jobs.js';
import { processCleanup, scheduleCleanup7 } from '../modules/cleanup/cleanup.service.js';
import { processData } from '../modules/data/data.worker.js';
import { processMonitor, scheduleMonitor } from '../modules/monitor/monitor.jobs.js';
import { writeHeartbeat } from '../modules/monitor/monitor.service.js';
import { processPrint } from '../modules/print/print.jobs.js';

/** 7-modul fon ishlari (7.12). `WORKER_QUEUES` bilan jarayonlarga bo'linadi. */

type Q7 = 'analytics' | 'monitor' | 'backup' | 'data' | 'print' | 'cleanup';

export function module7Queues(spec = env.WORKER_QUEUES): Set<Q7> {
  const all: Q7[] = ['analytics', 'monitor', 'backup', 'data', 'print', 'cleanup'];
  if (spec.trim() === 'all') return new Set(all);
  const want = new Set(spec.split(',').map((s) => s.trim()));
  return new Set(all.filter((q) => want.has(q)));
}

export function startModule7Workers(only: Set<Q7> = module7Queues()): Worker[] {
  const w: Worker[] = [];
  if (only.has('analytics'))
    w.push(createWorker(QUEUES.analytics, processAnalytics, { concurrency: 1 }));
  if (only.has('monitor')) w.push(createWorker(QUEUES.monitor, processMonitor, { concurrency: 1 }));
  if (only.has('backup')) w.push(createWorker(QUEUES.backup, processBackup, { concurrency: 1 }));
  if (only.has('data')) w.push(createWorker(QUEUES.data, processData, { concurrency: 2 }));
  if (only.has('print')) w.push(createWorker(QUEUES.print, processPrint, { concurrency: 2 }));
  if (only.has('cleanup')) w.push(createWorker(QUEUES.cleanup, processCleanup, { concurrency: 1 }));
  return w;
}

export async function scheduleModule7(only: Set<Q7> = module7Queues()): Promise<void> {
  if (only.has('analytics')) await scheduleAnalytics();
  if (only.has('monitor')) await scheduleMonitor({ startupDelayMs: 60_000 });
  if (only.has('backup')) await scheduleBackup();
  if (only.has('cleanup')) await scheduleCleanup7();
}

/** Worker yurak urishi (7.7.3 `core.worker`): har 15 soniyada. */
export function startHeartbeat(intervalMs = 15_000): () => void {
  void writeHeartbeat().catch(() => undefined);
  const t = setInterval(() => void writeHeartbeat().catch(() => undefined), intervalMs);
  t.unref();
  return () => clearInterval(t);
}
