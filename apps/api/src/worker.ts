import type { Job } from 'bullmq';
import { scheduleConversations, startConversationWorkers } from './jobs/conversations.js';
import { processCrm, scheduleCrm } from './jobs/crm.js';
import { processMaintenance, scheduleMaintenance } from './jobs/maintenance.js';
import { startSalesWorkers } from './jobs/sales.js';
import { scheduleTasks, startTaskWorkers } from './jobs/tasks.js';
// --- 7-modul ---
import { scheduleModule7, startHeartbeat, startModule7Workers } from './jobs/module7.js';
import { closePdfBrowser } from './lib/pdf.js';
import { domainEvents, type DomainEventJobData } from './lib/domainEvents.js';
// --- 8-modul ---
import { scheduleCatalog, startCatalogWorkers } from './jobs/catalog.js';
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
  // --- 8-modul ---
  ...startCatalogWorkers(),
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
const stopHeartbeat = startHeartbeat();
// --- 8-modul ---
await scheduleCatalog();
logger.info('worker ishga tushdi');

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
