import {
  Queue,
  QueueEvents,
  Worker,
  type JobsOptions,
  type Processor,
  type WorkerOptions,
} from 'bullmq';
import type { Redis } from 'ioredis';
import { createRedis } from './redis.js';

/** Navbat nomlari. Yangi modul o'z navbatini shu yerga qo'shadi. */
export const QUEUES = {
  domainEvents: 'domain-events',
  maintenance: 'maintenance',
  crm: 'crm',
  // 2-modul (2.7.4, 2.10.4, 2.11.5)
  inbound: 'inbound',
  outbound: 'outbound',
  media: 'media',
  conversations: 'conversations',
  // 3-modul (3.20): vazifa fon ishlari va push yuborish.
  tasks: 'tasks',
  push: 'push',
  // 4-modul (4.13.3): prays-list tayyorlash.
  sales: 'sales',
  // --- 5-modul --- faollik flush, avtomatik «ketdi», tozalash.
  staff: 'staff',
  // --- 7-modul (7.12) ---
  analytics: 'analytics',
  monitor: 'monitor',
  backup: 'backup',
  data: 'data',
  print: 'print',
  cleanup: 'cleanup',
  // --- 9-modul --- (9.2.3): webhook inbox va integratsiya fon ishlari.
  integrationsInbound: 'integrations-inbound',
  integrations: 'integrations',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

let connection: Redis | null = null;
function queueConnection(): Redis {
  // BullMQ talabi: maxRetriesPerRequest = null.
  connection ??= createRedis({ maxRetriesPerRequest: null });
  return connection;
}

const queues = new Map<string, Queue>();
const queueEvents = new Map<string, QueueEvents>();

/** Ish tugashini kutish uchun (`job.waitUntilFinished`). */
export async function getQueueEvents(name: QueueName): Promise<QueueEvents> {
  let e = queueEvents.get(name);
  if (!e) {
    e = new QueueEvents(name, { connection: createRedis({ maxRetriesPerRequest: null }) });
    queueEvents.set(name, e);
    await e.waitUntilReady();
  }
  return e;
}
const workers = new Set<Worker>();

export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: { count: 1000 },
  removeOnFail: { count: 5000 },
};

export function getQueue(name: QueueName): Queue {
  let q = queues.get(name);
  if (!q) {
    q = new Queue(name, { connection: queueConnection(), defaultJobOptions: DEFAULT_JOB_OPTIONS });
    queues.set(name, q);
  }
  return q;
}

export function createWorker(
  name: QueueName,
  processor: Processor,
  opts: Omit<WorkerOptions, 'connection'> = {},
): Worker {
  const worker = new Worker(name, processor, {
    connection: createRedis({ maxRetriesPerRequest: null }),
    ...opts,
  });
  workers.add(worker);
  worker.on('closed', () => workers.delete(worker));
  return worker;
}

/**
 * Hamma worker'larni pauza qiladi va ularning joriy (active) ishlari tugashini kutadi.
 * Testlarda jadvallarni tozalashdan oldin ishlatiladi: aks holda tozalash fonda bazaga
 * yozayotgan ish bilan to'qnashib, deadlock beradi.
 */
export async function pauseWorkers(): Promise<void> {
  await Promise.all([...workers].map((w) => w.pause()));
}

/** `pauseWorkers` dan keyin worker'larni qayta yoqadi. */
export async function resumeWorkers(): Promise<void> {
  await Promise.all([...workers].map((w) => w.resume()));
}

export async function closeQueues(): Promise<void> {
  await Promise.all([...workers].map((w) => w.close()));
  await Promise.all([...queueEvents.values()].map((e) => e.close()));
  queueEvents.clear();
  await Promise.all([...queues.values()].map((q) => q.close()));
  queues.clear();
  workers.clear();
  connection = null;
}

// --- 6-modul --- (6.4.3): har qoidaga alohida navbat `auto.{ruleKey}`. Nomlar dinamik
// (registr), shuning uchun `QUEUES` ro'yxatida emas; ulanish va yopish umumiy.

export function getNamedQueue(name: string): Queue {
  return getQueue(name as QueueName);
}

export function createNamedWorker(
  name: string,
  processor: Processor,
  opts: Omit<WorkerOptions, 'connection'> = {},
): Worker {
  return createWorker(name as QueueName, processor, opts);
}

/** Navbat nomi ochiq turmi (testlar va panel uchun). */
export function isQueueOpen(name: string): boolean {
  return queues.has(name);
}
