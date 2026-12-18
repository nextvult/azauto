import { statfs } from 'node:fs/promises';
import { prisma } from '../../../lib/prisma.js';
import { getQueue, QUEUES } from '../../../lib/queue.js';
import { redis } from '../../../lib/redis.js';
import { renderHtmlToPdf } from '../../../lib/pdf.js';
import {
  listCleanupJobs,
  registerHealthCheck,
  type CheckResult,
  type HealthCheck,
} from '../../../lib/registries.js';
import { getState } from '../../analytics/rollup.js';
import { backupConfig } from '../../backup/backup.config.js';
import { workerCheckResult } from '../monitor.service.js';

/** Yadro tekshiruvlari (7.7.3). */

export const coreCheckConfig = {
  dbSlowMs: 500,
  queueFailedWarn: 50,
  queueWaitWarnMs: 10 * 60_000,
  queueWaitCritMs: 60 * 60_000,
  rollupWarnMs: 5 * 60_000,
  rollupCritMs: 30 * 60_000,
  printEngineTtlSec: 24 * 3600,
};

export const coreDb: HealthCheck = {
  key: 'core.db',
  group: 'core',
  external: false,
  ignorable: false,
  async run() {
    const t = Date.now();
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      return { status: 'CRIT', code: 'DB_DOWN' };
    }
    const ms = Date.now() - t;
    return ms > coreCheckConfig.dbSlowMs
      ? { status: 'WARN', code: 'DB_SLOW', params: { ms } }
      : { status: 'OK', code: 'OK', params: { ms } };
  },
};

export const coreRedis: HealthCheck = {
  key: 'core.redis',
  group: 'core',
  external: false,
  ignorable: false,
  async run() {
    try {
      await redis.ping();
      return { status: 'OK', code: 'OK' };
    } catch {
      return { status: 'CRIT', code: 'REDIS_DOWN' };
    }
  },
};

export const coreWorker: HealthCheck = {
  key: 'core.worker',
  group: 'core',
  external: false,
  ignorable: false,
  run: () => workerCheckResult(),
};

export const coreQueues: HealthCheck = {
  key: 'core.queues',
  group: 'core',
  external: false,
  ignorable: false,
  async run({ now }) {
    const out: CheckResult[] = [];
    for (const name of Object.values(QUEUES)) {
      const q = getQueue(name);
      const [failed, oldest] = await Promise.all([
        q.getJobs(['failed'], 0, coreCheckConfig.queueFailedWarn * 2, false),
        q.getJobs(['wait'], 0, 0, true),
      ]);
      const hourAgo = now.getTime() - 3600_000;
      const failedHour = failed.filter((j) => (j.finishedOn ?? j.timestamp) >= hourAgo).length;
      const waitMs = oldest[0] ? Math.max(0, now.getTime() - oldest[0].timestamp) : 0;
      const waitMin = Math.round(waitMs / 60_000);
      if (waitMs > coreCheckConfig.queueWaitCritMs) {
        out.push({
          subject: name,
          status: 'CRIT',
          code: 'QUEUE_STUCK',
          params: { waitMin, failedHour },
        });
      } else if (waitMs > coreCheckConfig.queueWaitWarnMs) {
        out.push({
          subject: name,
          status: 'WARN',
          code: 'QUEUE_SLOW',
          params: { waitMin, failedHour },
        });
      } else if (failedHour >= coreCheckConfig.queueFailedWarn) {
        out.push({ subject: name, status: 'WARN', code: 'QUEUE_FAILED', params: { failedHour } });
      }
    }
    return out.length ? out : { status: 'OK', code: 'OK' };
  },
};

export const coreDisk: HealthCheck = {
  key: 'core.disk',
  group: 'core',
  external: false,
  ignorable: false,
  async run({ getSetting }) {
    const lim = await getSetting('monitor.disk');
    const dirs: Array<[string, string]> = [['files', backupConfig.filesDir]];
    if (backupConfig.localDir) dirs.push(['backup', backupConfig.localDir]);
    const out: CheckResult[] = [];
    for (const [subject, dir] of dirs) {
      try {
        const s = await statfs(dir);
        const freePct = s.blocks > 0 ? Math.round((s.bavail / s.blocks) * 10000) / 100 : 0;
        const freeMb = Math.round((s.bavail * s.bsize) / 1048576);
        const status =
          freePct < lim.critFreePct ? 'CRIT' : freePct < lim.warnFreePct ? 'WARN' : 'OK';
        out.push({
          subject,
          status,
          code: status === 'OK' ? 'OK' : 'DISK_LOW',
          params: { freePct, freeMb },
        });
      } catch {
        out.push({ subject, status: 'WARN', code: 'DISK_UNAVAILABLE' });
      }
    }
    return out;
  },
};

/** 7.11.3: ro'yxatdagi tozalash ishi `everyHours × 2` dan uzoq hisobot bermasa yoki xato bilan. */
export const coreCleanup: HealthCheck = {
  key: 'core.cleanup',
  group: 'core',
  external: false,
  ignorable: false,
  async run({ now }) {
    const jobs = listCleanupJobs();
    if (!jobs.length) return { status: 'OK', code: 'OK' };
    const keys = jobs.map((j) => j.key);
    const [last, firstRunAt] = await Promise.all([
      prisma.$queryRaw<Array<{ key: string; ranAt: Date; error: string | null }>>`
        SELECT DISTINCT ON (key) key, "ranAt", error FROM "CleanupRun"
        WHERE key = ANY(${keys}::text[]) ORDER BY key, "ranAt" DESC`,
      getState<string>('monitor.firstRunAt'),
    ]);
    const map = new Map(last.map((r) => [r.key, r]));
    // Hali hisobot bermagan ish: monitor birinchi ishga tushgan vaqtdan hisoblanadi.
    const start = firstRunAt ? new Date(firstRunAt) : now;
    return jobs.map((j): CheckResult => {
      const r = map.get(j.key);
      const limit = j.everyHours * 2 * 3600_000;
      if (r?.error) return { subject: j.key, status: 'WARN', code: 'CLEANUP_FAILED' };
      const at = r?.ranAt ?? start;
      if (now.getTime() - at.getTime() > limit) {
        return {
          subject: j.key,
          status: 'WARN',
          code: 'CLEANUP_STALE',
          params: { lastRunAt: r?.ranAt?.toISOString() ?? null, everyHours: j.everyHours },
        };
      }
      return { subject: j.key, status: 'OK', code: 'OK' };
    });
  },
};

export const analyticsRollup: HealthCheck = {
  key: 'analytics.rollup',
  group: 'core',
  external: false,
  ignorable: false,
  async run({ now }) {
    const r = await prisma.anDirty.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    const lag = r ? now.getTime() - r.createdAt.getTime() : 0;
    const lagMin = Math.round(lag / 60_000);
    if (lag > coreCheckConfig.rollupCritMs)
      return { status: 'CRIT', code: 'ROLLUP_LAG', params: { lagMin } };
    if (lag > coreCheckConfig.rollupWarnMs)
      return { status: 'WARN', code: 'ROLLUP_LAG', params: { lagMin } };
    return { status: 'OK', code: 'OK' };
  },
};

/** Kuniga 1 marta: Chromium bo'sh sahifadan PDF yasay oladimi (natija Redis'da 24 soat). */
export const printEngine: HealthCheck = {
  key: 'print.engine',
  group: 'core',
  external: false,
  ignorable: false,
  timeoutMs: 45_000,
  async run() {
    const cached = await redis.get('monitor:print-engine');
    if (cached) return JSON.parse(cached) as CheckResult;
    let res: CheckResult;
    try {
      const stream = await renderHtmlToPdf({ html: '<!doctype html><p>ok</p>' });
      let bytes = 0;
      for await (const chunk of stream) bytes += (chunk as Buffer).length;
      res =
        bytes > 0 ? { status: 'OK', code: 'OK' } : { status: 'WARN', code: 'PRINT_ENGINE_FAILED' };
    } catch {
      res = { status: 'WARN', code: 'PRINT_ENGINE_FAILED' };
    }
    await redis.set(
      'monitor:print-engine',
      JSON.stringify(res),
      'EX',
      coreCheckConfig.printEngineTtlSec,
    );
    return res;
  },
};

export const CORE_CHECKS: HealthCheck[] = [
  coreDb,
  coreRedis,
  coreWorker,
  coreQueues,
  coreDisk,
  coreCleanup,
  analyticsRollup,
  printEngine,
];

export function registerCoreChecks(): Array<() => void> {
  return CORE_CHECKS.map((c) => registerHealthCheck(c));
}
