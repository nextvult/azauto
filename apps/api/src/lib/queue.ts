import { Queue, Worker, type JobsOptions, type Processor, type WorkerOptions } from 'bullmq';
import type { Redis } from 'ioredis';
import { createRedis } from './redis.js';

/** Navbat nomlari. Yangi modul o'z navbatini shu yerga qo'shadi. */
export const QUEUES = {
  domainEvents: 'domain-events',
  maintenance: 'maintenance',
  crm: 'crm',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

let connection: Redis | null = null;
function queueConnection(): Redis {
  // BullMQ talabi: maxRetriesPerRequest = null.
  connection ??= createRedis({ maxRetriesPerRequest: null });
  return connection;
}

const queues = new Map<string, Queue>();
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

export async function closeQueues(): Promise<void> {
  await Promise.all([...workers].map((w) => w.close()));
  await Promise.all([...queues.values()].map((q) => q.close()));
  queues.clear();
  workers.clear();
  connection = null;
}
