import type { Job } from 'bullmq';
import { scheduleConversations, startConversationWorkers } from './jobs/conversations.js';
import { processCrm, scheduleCrm } from './jobs/crm.js';
import { processMaintenance, scheduleMaintenance } from './jobs/maintenance.js';
import { startSalesWorkers } from './jobs/sales.js';
import { scheduleTasks, startTaskWorkers } from './jobs/tasks.js';
// --- 7-modul ---
import { scheduleModule7, startHeartbeat, startModule7Workers } from './jobs/module7.js';
import { closePdfBrowser } from './lib/pdf.js';
import { getHeapStatistics } from 'node:v8';
import { env } from './config/env.js';
import { domainEvents, type DomainEventJobData } from './lib/domainEvents.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { closeQueues, createWorker, QUEUES } from './lib/queue.js';
import { closeAllRedis } from './lib/redis.js';
// --- 5-modul ---
import { scheduleStaff, startStaffWorkers } from './jobs/staff.js';
import { scheduleCache } from './modules/staff/schedule.cache.js';
import { useSocketEmitter } from './lib/socket.js';
import { registerListeners } from './modules/listeners.js';
import { settingsStore } from './modules/settings/settings.service.js';
// --- 6-modul ---
import { startAutomationWorkers } from './jobs/automation.js';
// --- 9-modul ---
import { scheduleIntegrations, startIntegrationWorkers } from './jobs/integrations.js';

/** Fon ishlari alohida jarayonda (A.1.5). */
registerListeners();
useSocketEmitter();
await settingsStore.subscribe();

const workers = [
  createWorker(
    QUEUES.domainEvents,
    (job: Job<DomainEventJobData>) => domainEvents.processJob(job),
    {
      concurrency: 10,
    },
  ),
  createWorker(QUEUES.maintenance, processMaintenance, { concurrency: 1 }),
  createWorker(QUEUES.crm, processCrm, { concurrency: 1 }),
  ...startConversationWorkers(),
  ...startTaskWorkers(),
  ...startSalesWorkers(),
  // --- 5-modul ---
  ...startStaffWorkers(),
  // --- 7-modul ---
  ...startModule7Workers(),
  // --- 9-modul ---
  ...startIntegrationWorkers(),
];
for (const w of workers) {
  w.on('failed', (job, err) =>
    logger.error({ err, queue: w.name, job: job?.name, attempts: job?.attemptsMade }, 'job xato'),
  );
}
await scheduleMaintenance();
await scheduleCrm();
await scheduleConversations();
await scheduleTasks();
// --- 5-modul ---
await scheduleCache.subscribe();
await scheduleStaff();
// --- 7-modul ---
await scheduleModule7();
await scheduleIntegrations(); // --- 9-modul ---
// --- 6-modul --- (rejalar va har qoidaga worker)
workers.push(...(await startAutomationWorkers()));
const stopHeartbeat = startHeartbeat();
logger.info('worker ishga tushdi');
// --- 7-modul: heap chegarasi `scripts/worker.mjs` orqali (`WORKER_MAX_OLD_SPACE_MB`) ---
{
  const heapMb = Math.round(getHeapStatistics().heap_size_limit / 1048576);
  if (heapMb < env.WORKER_MAX_OLD_SPACE_MB || heapMb > env.WORKER_MAX_OLD_SPACE_MB + 256) {
    logger.warn(
      { heapMb, expectedMb: env.WORKER_MAX_OLD_SPACE_MB },
      "worker heap chegarasi WORKER_MAX_OLD_SPACE_MB'ga mos emas: `node scripts/worker.mjs` bilan ishga tushiring",
    );
  }
}

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "worker to'xtatilmoqda");
  const force = setTimeout(() => process.exit(1), 15_000);
  force.unref();
  // --- 7-modul ---
  stopHeartbeat();
  await closePdfBrowser().catch(() => undefined);
  await closeQueues();
  await settingsStore.unsubscribe();
  await scheduleCache.unsubscribe(); // --- 5-modul ---
  await closeAllRedis();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
