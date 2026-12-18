import type { Job } from 'bullmq';
import { AppError, isAppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { emitTo, rooms } from '../../../lib/socket.js';
import { uuidv7 } from '../../../lib/uuid.js';
import { notify } from '../../notifications/notifications.service.js';
import { listActiveWithPermission } from '../../users/users.service.js';
import { createContext, newCounters, recordGaveUp, type RunCounters } from './context.js';
import { dirtyKey, setRuleProcessor } from './queues.js';
import type { PreviewItem, RuleDefinition, RuleJobData } from './registry.js';
import { clock, getRuleState } from './state.js';

/** Runner (6.4.4, 6.4.10): o'tish qulfi, `RuleRun` jurnali, xatolar va avtomatik to'xtatish. */

// --- O'tish qulfi (Redis): `SET NX PX`, uzaytirish, Lua bilan «faqat o'zimniki» bo'shatish ---

const lockKey = (key: string) => `lock:auto:${key}`;
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;
const EXTEND = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end`;

export async function acquireRunLock(
  key: string,
  runId: string,
  ttlMs: number,
): Promise<(() => Promise<void>) | null> {
  const ok = await redis.set(lockKey(key), runId, 'PX', ttlMs, 'NX');
  if (ok !== 'OK') return null;
  const timer = setInterval(
    () => {
      void redis.eval(EXTEND, 1, lockKey(key), runId, String(ttlMs)).catch(() => undefined);
    },
    Math.max(1000, Math.floor(ttlMs / 3)),
  );
  timer.unref();
  return async () => {
    clearInterval(timer);
    await redis.eval(RELEASE, 1, lockKey(key), runId).catch(() => undefined);
  };
}

export async function isRunLocked(key: string): Promise<boolean> {
  return (await redis.exists(lockKey(key))) === 1;
}

const lockTtl = (def: RuleDefinition<unknown>) =>
  Math.max(60_000, 2 * (def.schedule?.every ?? 5 * 60_000));

// --- Tashqi bog'liqlik xatolari (6.4.10) ---

const DEPENDENCY_ERRORS = new Set([
  'AI_PROVIDER_UNAVAILABLE',
  'AI_QUOTA_EXHAUSTED',
  'SMS_PROVIDER_UNAVAILABLE',
]);

function errorCode(err: unknown): string {
  if (isAppError(err)) return err.code;
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200);
}

async function noteDependencyFailure(key: string, code: string): Promise<void> {
  if (!DEPENDENCY_ERRORS.has(code)) return;
  const now = clock.now();
  await prisma.$executeRaw`
    UPDATE "AutomationRule" SET
      "suspendedUntil" = CASE WHEN "dependencyFailures" + 1 >= 5
        THEN ${new Date(now.getTime() + 15 * 60_000)}::timestamptz ELSE "suspendedUntil" END,
      "suspendReason" = CASE WHEN "dependencyFailures" + 1 >= 5 THEN ${code} ELSE "suspendReason" END,
      "dependencyFailures" = CASE WHEN "dependencyFailures" + 1 >= 5 THEN 0 ELSE "dependencyFailures" + 1 END
    WHERE key = ${key}`;
}

// --- EVENT / DELAYED job ---

export interface JobAttempt {
  attempt: number;
  attempts: number;
}

/**
 * Bitta job: shart job ishga tushganda (o'sha paytdagi holat bo'yicha) qayta tekshiriladi.
 * Qoida o'chiq bo'lsa jim o'tadi; to'xtatilgan bo'lsa job `suspendedUntil`ga suriladi.
 */
export async function processRuleJob(
  def: RuleDefinition<unknown>,
  data: RuleJobData,
  attempt: JobAttempt = { attempt: 1, attempts: 1 },
): Promise<{ rescheduleAt: Date } | null> {
  if (!def.onJob) return null;
  const state = await getRuleState(def);
  if (!state.enabled) return null;
  const now = clock.now();
  if (state.suspendedUntil && state.suspendedUntil > now) {
    return { rescheduleAt: state.suspendedUntil };
  }
  const ctx = await createContext(def, state, { touch: true });
  // Birlashtiriladigan job: boshida «iflos» belgisi olinadi; bajarilish davomida yangi hodisa
  // kelsa (belgi qayta qo'yilsa) job yana bir marta ishlaydi — hodisa yo'qolmaydi.
  const dirty = data.coalesce ? dirtyKey(def.key, data.dedupeKey) : null;
  if (dirty) await redis.del(dirty);
  try {
    const out = await def.onJob(data, ctx);
    if (out && 'rescheduleAt' in out) return out;
    if (dirty) {
      const again = await redis.get(dirty);
      if (again !== null) {
        const at = Math.max(Number(again) || 0, clock.now().getTime());
        return { rescheduleAt: new Date(at) };
      }
    }
    return null;
  } catch (err) {
    const code = errorCode(err);
    await noteDependencyFailure(def.key, code).catch(() => undefined);
    await noteJobFailure(def.key, code).catch(() => undefined);
    if (attempt.attempt >= attempt.attempts) {
      const d = data.data;
      await recordGaveUp(
        def.key,
        data.dedupeKey,
        {
          clientId: (d.clientId as string | undefined) ?? null,
          dealId: (d.dealId as string | undefined) ?? null,
        },
        code,
      );
    }
    throw err;
  }
}

// --- Rejali o'tish (SWEEP / DUE_SCAN / CRON) ---

export interface RunOptions {
  runId?: string;
  actorId?: string | null;
  unlimited?: boolean;
}

export interface RunResult {
  runId: string;
  status: 'OK' | 'PARTIAL' | 'FAILED' | 'SKIPPED' | 'LOCKED' | 'DISABLED';
  counters: RunCounters;
}

function statusOf(c: RunCounters, error: string | null): 'OK' | 'PARTIAL' | 'FAILED' {
  if (error) return 'FAILED';
  if (c.failed > 0) return c.affected > 0 || c.skipped > 0 ? 'PARTIAL' : 'FAILED';
  return 'OK';
}

/** `RunContext` ga qo'lda ishga tushirish belgisi (`awaiting_reply_task` limitsiz). */
export const runFlags = new WeakMap<object, RunOptions>();

export async function runScheduled(
  def: RuleDefinition<unknown>,
  trigger: 'SCHEDULE' | 'MANUAL' | 'RECONCILE',
  o: RunOptions = {},
): Promise<RunResult> {
  const runId = o.runId ?? uuidv7();
  const counters = newCounters();
  if (!def.run) return { runId, status: 'SKIPPED', counters };
  const state = await getRuleState(def);
  if (!state.enabled && trigger !== 'MANUAL') return { runId, status: 'DISABLED', counters };
  const startedAt = clock.now();
  if (state.suspendedUntil && state.suspendedUntil > startedAt && trigger !== 'MANUAL') {
    return { runId, status: 'SKIPPED', counters };
  }
  const release = await acquireRunLock(def.key, runId, lockTtl(def));
  if (!release) {
    if (trigger === 'MANUAL') throw new AppError('AUTOMATION_RUN_IN_PROGRESS');
    return { runId, status: 'LOCKED', counters };
  }
  let error: string | null = null;
  try {
    const ctx = await createContext(def, state, { runId, counters });
    runFlags.set(ctx, o);
    await def.run(ctx);
  } catch (err) {
    error = errorCode(err);
    logger.error({ err, key: def.key }, "automation: o'tish xato berdi");
    await noteDependencyFailure(def.key, error).catch(() => undefined);
  } finally {
    await release();
  }
  const status = statusOf(counters, error);
  await recordRun(def, {
    runId,
    trigger,
    dryRun: state.dryRun,
    startedAt,
    status,
    counters,
    error,
    actorId: o.actorId ?? null,
  });
  return { runId, status, counters };
}

async function recordRun(
  def: RuleDefinition<unknown>,
  r: {
    runId: string;
    trigger: 'SCHEDULE' | 'MANUAL' | 'RECONCILE';
    dryRun: boolean;
    startedAt: Date;
    status: 'OK' | 'PARTIAL' | 'FAILED';
    counters: RunCounters;
    error: string | null;
    actorId: string | null;
  },
): Promise<void> {
  const now = clock.now();
  const c = r.counters;
  const nothing = c.scanned === 0 && c.affected === 0 && c.failed === 0 && !r.error;
  // 6.3.2: hech narsa topmagan va xatosiz o'tish yozilmaydi (qo'lda ishga tushirish — yoziladi).
  if (!nothing || r.trigger === 'MANUAL') {
    await prisma.ruleRun.create({
      data: {
        id: r.runId,
        ruleKey: def.key,
        trigger: r.trigger,
        dryRun: r.dryRun,
        startedAt: r.startedAt,
        finishedAt: now,
        status: r.status,
        scanned: c.scanned,
        affected: c.affected,
        skipped: c.skipped,
        failed: c.failed,
        skipReasons: c.skipReasons,
        error: r.error,
        actorId: r.actorId,
      },
    });
  }
  const failed = r.status === 'FAILED';
  const rows = await prisma.$queryRaw<
    Array<{ consecutiveFailures: number; failingNotifiedAt: Date | null }>
  >`
    UPDATE "AutomationRule" SET "lastRunAt" = ${now},
      "lastRunStatus" = ${nothing ? 'OK' : r.status}::"RuleRunStatus",
      "lastSuccessAt" = CASE WHEN ${failed} THEN "lastSuccessAt" ELSE ${now}::timestamptz END,
      "lastAffected" = CASE WHEN ${nothing} THEN "lastAffected" ELSE ${c.affected} END,
      "lastError" = CASE WHEN ${failed} THEN ${r.error ?? 'FAILED'} ELSE "lastError" END,
      "lastErrorAt" = CASE WHEN ${failed} THEN ${now}::timestamptz ELSE "lastErrorAt" END,
      "consecutiveFailures" = CASE WHEN ${failed} THEN "consecutiveFailures" + 1 ELSE 0 END,
      "dependencyFailures" = CASE WHEN ${failed} THEN "dependencyFailures" ELSE 0 END,
      "updatedAt" = ${now}
    WHERE key = ${def.key}
    RETURNING "consecutiveFailures", "failingNotifiedAt"`;
  const row = rows[0];
  if (row) {
    await emitRuleStatus(def.key, {
      health: row.consecutiveFailures >= 3 ? 'ERROR' : 'OK',
      lastRunAt: now,
      lastAffected: c.affected,
      ...(failed ? { lastError: r.error } : {}),
    });
  }
  if (row && failed && row.consecutiveFailures >= 3) await notifyFailing(def.key, r.error, now);
}

/** 6.7: `automation.rule_status` — har qoida uchun 5 soniyada ko'pi bilan bitta. */
async function emitRuleStatus(key: string, payload: Record<string, unknown>): Promise<void> {
  const ok = await redis.set(`auto:status:${key}`, '1', 'EX', 5, 'NX').catch(() => null);
  if (ok === 'OK') emitTo(rooms.admins, 'automation.rule_status', { key, ...payload });
}

/**
 * 6.4.10: 10 daqiqada 20+ muvaffaqiyatsiz job — bitta `FAILED` o'tish kabi hisoblanadi
 * (`consecutiveFailures + 1`, 3 ga yetsa adminlarga bildirishnoma).
 */
async function noteJobFailure(key: string, code: string): Promise<void> {
  const k = `auto:jobfail:${key}`;
  const n = await redis.incr(k);
  if (n === 1) await redis.expire(k, 600);
  if (n < 20) return;
  await redis.del(k);
  const now = clock.now();
  const rows = await prisma.$queryRaw<Array<{ consecutiveFailures: number }>>`
    UPDATE "AutomationRule" SET "consecutiveFailures" = "consecutiveFailures" + 1,
      "lastError" = ${code}, "lastErrorAt" = ${now}, "lastRunStatus" = 'FAILED', "updatedAt" = ${now}
    WHERE key = ${key} RETURNING "consecutiveFailures"`;
  if ((rows[0]?.consecutiveFailures ?? 0) >= 3) await notifyFailing(key, code, now);
}

/** 6.4.10: 3 ta ketma-ket `FAILED` → adminlarga `AUTOMATION_RULE_FAILING` (12 soatda bir marta). */
async function notifyFailing(key: string, error: string | null, now: Date): Promise<void> {
  const claimed = await prisma.automationRule.updateMany({
    where: {
      key,
      OR: [
        { failingNotifiedAt: null },
        { failingNotifiedAt: { lt: new Date(now.getTime() - 12 * 3600_000) } },
      ],
    },
    data: { failingNotifiedAt: now },
  });
  if (!claimed.count) return;
  const admins = await listActiveWithPermission('automation.adminAlerts');
  if (!admins.length) return;
  await notify({
    type: 'AUTOMATION_RULE_FAILING',
    userIds: admins.map((a) => a.id),
    data: { ruleKey: key, error },
  }).catch((err: unknown) => logger.error({ err, key }, 'AUTOMATION_RULE_FAILING yuborilmadi'));
}

/** Oldindan ko'rish (6.4.9-3): hech narsa yozmaydi, 100 tagacha. */
export async function previewRule(
  def: RuleDefinition<unknown>,
): Promise<{ items: PreviewItem[]; total: number }> {
  const items: PreviewItem[] = [];
  if (def.run) {
    const state = await getRuleState(def);
    const ctx = await createContext(def, { ...state, dryRun: false }, { preview: items });
    runFlags.set(ctx, { unlimited: true });
    await def.run(ctx);
  }
  return { items: items.slice(0, 100), total: items.length };
}

/** Bufer flush (6.5.5). */
export async function runFlush(def: RuleDefinition<unknown>): Promise<void> {
  if (!def.flush) return;
  const state = await getRuleState(def);
  const ctx = await createContext(def, state, {});
  await def.flush(ctx);
}

// --- BullMQ processor ---

setRuleProcessor(async (def, job: Job) => {
  switch (job.name) {
    case 'sched': {
      const trigger = (job.data as { trigger?: 'SCHEDULE' | 'RECONCILE' }).trigger ?? 'SCHEDULE';
      return runScheduled(def, trigger);
    }
    case 'manual': {
      const d = job.data as { runId: string; actorId: string | null };
      return runScheduled(def, 'MANUAL', { runId: d.runId, actorId: d.actorId, unlimited: true });
    }
    case 'flush':
      return runFlush(def);
    default:
      return processRuleJob(def, job.data as RuleJobData, {
        attempt: job.attemptsMade + 1,
        attempts: job.opts.attempts ?? 1,
      });
  }
});
