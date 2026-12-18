import { DelayedError, type Job, type JobsOptions, type Worker } from 'bullmq';
import { logger } from '../../../lib/logger.js';
import { redis } from '../../../lib/redis.js';
import { createNamedWorker, getNamedQueue } from '../../../lib/queue.js';
import { getCompanyTimezone } from '../../settings/settings.service.js';
import {
  getRule,
  listRules,
  onRuleRegistered,
  type RuleDefinition,
  type RuleJobData,
} from './registry.js';
import { clock } from './state.js';

/**
 * Navbatlar (6.4.3): har qoidaga alohida `auto.{ruleKey}` navbati, rejalar
 * `upsertJobScheduler('sched.{ruleKey}')`, kechiktirilgan job `jobId = {ruleKey}.{dedupeKey}`.
 */

export const ruleQueueName = (key: string) => `auto.${key}`;

/** BullMQ maxsus `jobId` ichida `:` ishlatilmaydi (6.4.3-3). */
export const ruleJobId = (key: string, dedupeKey: string) =>
  `${key}.${dedupeKey}`.replace(/:/g, '.');

/** Birlashtiriladigan job uchun «bajarilayotganda yangi hodisa keldi» belgisi (Redis). */
export const dirtyKey = (key: string, dedupeKey: string) =>
  `auto:dirty:${ruleJobId(key, dedupeKey)}`;

const EVENT_JOB_OPTS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 10_000 },
  removeOnComplete: { age: 3600 },
  removeOnFail: { age: 7 * 24 * 3600 },
};

/** Testlar uchun: qayta urinish kechikishi (standart 10 s). */
export const queueConfig = { backoffMs: 10_000 };

/**
 * Kechiktirilgan job qo'yish. Bir xil `jobId` hali navbatda bo'lsa ikkinchisi qo'shilmaydi.
 * `coalesce` — bajarilgandan keyin `jobId` bo'shaydi (bir murojaatga bitta job, 6.6.1, 6.6.13).
 */
export async function scheduleRuleJob(
  key: string,
  dedupeKey: string,
  at: Date,
  data: Record<string, unknown> = {},
  o: { coalesce?: boolean } = {},
): Promise<void> {
  const delay = Math.max(0, at.getTime() - clock.now().getTime());
  if (o.coalesce) {
    // Job hozir bajarilayotgan bo'lsa (`active`), bir xil `jobId` bilan `add` jim tashlanadi va
    // hodisa yo'qolardi. Shuning uchun avval «iflos» belgisi: runner job boshida uni o'chiradi,
    // oxirida qayta qo'yilgan bo'lsa job yana bir marta ishlaydi (`dirtyKey`, `processRuleJob`).
    await redis.set(dirtyKey(key, dedupeKey), String(at.getTime()), 'EX', 86_400);
  }
  await getNamedQueue(ruleQueueName(key)).add(
    'job',
    {
      ruleKey: key,
      dedupeKey,
      data,
      ...(o.coalesce ? { coalesce: true } : {}),
    } satisfies RuleJobData,
    {
      ...EVENT_JOB_OPTS,
      backoff: { type: 'exponential', delay: queueConfig.backoffMs },
      jobId: ruleJobId(key, dedupeKey),
      delay,
      ...(o.coalesce ? { removeOnComplete: true, removeOnFail: true } : {}),
    },
  );
}

export type Processor = (def: RuleDefinition<unknown>, job: Job) => Promise<unknown>;

let processor: Processor | null = null;

/** Runner o'zini ulaydi (aylanma import bo'lmasligi uchun). */
export function setRuleProcessor(p: Processor): void {
  processor = p;
}

async function processJob(job: Job, token?: string): Promise<unknown> {
  const key = (job.queueName ?? '').replace(/^auto\./, '');
  const def = getRule(key);
  if (!def || !processor) {
    logger.warn({ key }, "automation: qoida topilmadi (o'chirilgan?)");
    return null;
  }
  const out = await processor(def, job);
  if (out && typeof out === 'object' && 'rescheduleAt' in out) {
    const at = (out as { rescheduleAt: Date }).rescheduleAt;
    await job.moveToDelayed(Math.max(at.getTime(), Date.now() + 1), token);
    throw new DelayedError();
  }
  return out ?? null;
}

const workers = new Map<string, Worker>();

async function startWorker(def: RuleDefinition<unknown>): Promise<Worker | null> {
  if (workers.has(def.key)) return null;
  const limit = def.limiter ? await def.limiter() : null;
  const w = createNamedWorker(ruleQueueName(def.key), processJob, {
    concurrency: 5,
    ...(limit ? { limiter: { max: limit.max, duration: limit.durationMs } } : {}),
  });
  w.on('failed', (job, err) => {
    if (err instanceof DelayedError) return;
    logger.error(
      { err, key: def.key, job: job?.id, attempts: job?.attemptsMade },
      'automation job xato',
    );
  });
  w.on('closed', () => workers.delete(def.key));
  workers.set(def.key, w);
  return w;
}

let autoStart = false;

/** Worker jarayoni (va testlar): har qoidaga bitta worker. Keyin qo'shilgan qoida ham ulanadi. */
export async function startRuleWorkers(): Promise<Worker[]> {
  const out: Worker[] = [];
  for (const def of listRules()) {
    const w = await startWorker(def);
    if (w) out.push(w);
  }
  if (!autoStart) {
    autoStart = true;
    onRuleRegistered((def) => void startWorker(def));
  }
  return out;
}

/** Faqat testlar uchun. */
export function stopAutoStart(): void {
  autoStart = false;
}

/**
 * Rejalarni yozish (6.4.3-2): yoqiq qoidaga `sched.{ruleKey}` (`every` yoki `pattern` + `tz`),
 * o'chiq qoidaning rejasi olib tashlanadi. Zona yoki qoida o'zgarsa qayta chaqiriladi.
 */
export async function syncRuleSchedules(
  enabledOf: (key: string) => Promise<boolean>,
  keys?: string[],
): Promise<void> {
  const tz = await getCompanyTimezone();
  for (const def of listRules()) {
    if (!def.schedule || (keys && !keys.includes(def.key))) continue;
    const q = getNamedQueue(ruleQueueName(def.key));
    const id = `sched.${def.key}`;
    if (!(await enabledOf(def.key))) {
      await q.removeJobScheduler(id);
      continue;
    }
    const repeat = def.schedule.every
      ? { every: def.schedule.every }
      : { pattern: def.schedule.cron!, tz };
    await q.upsertJobScheduler(id, repeat, {
      name: 'sched',
      data: { trigger: def.schedule.trigger ?? 'SCHEDULE' },
      opts: { attempts: 1, removeOnComplete: { age: 3600 }, removeOnFail: { age: 7 * 24 * 3600 } },
    });
  }
}

/** Navbat holati (panel, 6.7). */
export async function queueCounts(key: string) {
  const c = await getNamedQueue(ruleQueueName(key)).getJobCounts(
    'waiting',
    'delayed',
    'active',
    'failed',
  );
  return {
    waiting: c.waiting ?? 0,
    delayed: c.delayed ?? 0,
    active: c.active ?? 0,
    failed: c.failed ?? 0,
  };
}

/** Rejali qoidaning keyingi ishga tushishi (6.7 `nextRunAt`). */
export async function nextRunAt(key: string): Promise<Date | null> {
  const s = await getNamedQueue(ruleQueueName(key)).getJobScheduler(`sched.${key}`);
  return s?.next ? new Date(s.next) : null;
}

/** Bufer flush job'i (6.5.5): 60 soniyaga, `jobId` daqiqa bo'yicha — takror qo'shilmaydi. */
export async function scheduleFlush(key: string): Promise<void> {
  const now = clock.now().getTime();
  const minute = Math.floor(now / 60_000);
  await getNamedQueue(ruleQueueName(key)).add(
    'flush',
    {},
    {
      jobId: `${key}.flush.${minute}`,
      delay: 60_000,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: { age: 3600 },
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  );
}
