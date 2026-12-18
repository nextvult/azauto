import '../analytics/analytics.events.js';
import { env } from '../../config/env.js';
import { metaOf, type Actor } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import {
  listCleanupJobs,
  listHealthChecks,
  type CheckResult,
  type CheckStatus,
  type HealthCheck,
} from '../../lib/registries.js';
import { emitTo, rooms } from '../../lib/socket.js';
import { getState, setState } from '../analytics/rollup.js';
import { getSetting, updateSettings } from '../settings/settings.service.js';

/**
 * Tizim holati (7.7): registrdagi tekshiruvlarni ishga tushirish, natijani `MonitorState` ga
 * yozish, CRIT uchun adminga xabar, o'qish yo'llari.
 */

export const HEARTBEAT_KEY = 'worker:heartbeat';

export const monitorConfig = {
  concurrency: 5,
  defaultTimeoutMs: 10_000,
  /** `core.worker`: yurak urishi shundan eski bo'lsa CRIT (7.7.3). */
  workerStaleMs: 120_000,
  /** Watchdog: shundan eski bo'lsa ogohlantirish (7.7.4). */
  watchdogStaleMs: 180_000,
  /** 7.7.6: `EXTERNAL_CHECKS_ENABLED`, berilmasa `INTEGRATIONS_MODE = live` (9-modul env kaliti). */
  externalEnabled(): boolean {
    if (env.EXTERNAL_CHECKS_ENABLED !== undefined) return env.EXTERNAL_CHECKS_ENABLED;
    const mode =
      process.env.INTEGRATIONS_MODE ?? (env.NODE_ENV === 'production' ? 'live' : 'sandbox');
    return mode === 'live';
  },
};

const RANK: Record<CheckStatus, number> = { CRIT: 0, WARN: 1, OK: 2, OFF: 3 };

export const isIgnored = (ignored: ReadonlySet<string>, key: string, subject: string) =>
  ignored.has(key) || (subject !== '' && ignored.has(`${key}#${subject}`));

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      t = setTimeout(() => reject(new Error('CHECK_TIMEOUT')), ms);
    }),
  ]).finally(() => clearTimeout(t));
}

interface Row {
  key: string;
  subject: string;
  group: string;
  status: CheckStatus;
  code: string;
  params: Record<string, unknown> | null;
}

/** Bitta tekshiruvni xavfsiz bajarish: xato yoki vaqt tugashi → `WARN / CHECK_ERROR`. */
export async function runOneCheck(check: HealthCheck, now = new Date()): Promise<Row[]> {
  const base = { key: check.key, group: check.group };
  if (check.external && !monitorConfig.externalEnabled()) {
    return [{ ...base, subject: '', status: 'OFF', code: 'EXTERNAL_DISABLED', params: null }];
  }
  try {
    const r = await withTimeout(
      check.run({ now, getSetting, logger }),
      check.timeoutMs ?? monitorConfig.defaultTimeoutMs,
    );
    const list: CheckResult[] = Array.isArray(r) ? r : [r];
    return list.map((x) => ({
      ...base,
      subject: x.subject ?? '',
      status: x.status,
      code: x.code,
      params: x.params ?? null,
    }));
  } catch (err) {
    const timeout = err instanceof Error && err.message === 'CHECK_TIMEOUT';
    logger.warn({ err, key: check.key }, 'monitor: tekshiruv xato');
    return [
      {
        ...base,
        subject: '',
        status: 'WARN',
        code: 'CHECK_ERROR',
        params: timeout ? { reason: 'TIMEOUT' } : { reason: 'ERROR' },
      },
    ];
  }
}

async function ignoredSet(): Promise<Set<string>> {
  return new Set(await getSetting('monitor.ignored'));
}

/**
 * Natijalarni saqlash va ogohlantirish (7.7.5). Ogohlantirish shartli `UPDATE` bilan: bir vaqtda
 * ikki jarayon (ish va watchdog) bir CRIT uchun ikki xabar yubormaydi.
 */
export async function applyResults(rows: Row[], now = new Date()): Promise<void> {
  if (!rows.length) return;
  const ignored = await ignoredSet();
  const cooldownH = await getSetting('monitor.alertCooldownHours');
  const ignorable = new Map(listHealthChecks().map((c) => [c.key, c.ignorable]));
  const prev = await prisma.monitorState.findMany({
    where: { OR: rows.map((r) => ({ key: r.key, subject: r.subject })) },
  });
  const prevMap = new Map(prev.map((p) => [`${p.key}\u0000${p.subject}`, p]));
  for (const raw of rows) {
    const r =
      ignorable.get(raw.key) && isIgnored(ignored, raw.key, raw.subject)
        ? { ...raw, status: 'OFF' as const, code: 'IGNORED', params: null }
        : raw;
    const p = prevMap.get(`${r.key}\u0000${r.subject}`);
    const since = p && p.status === r.status ? p.since : now;
    const params = r.params ? (r.params as Prisma.InputJsonValue) : Prisma.DbNull;
    await prisma.monitorState.upsert({
      where: { key_subject: { key: r.key, subject: r.subject } },
      create: {
        key: r.key,
        subject: r.subject,
        group: r.group,
        status: r.status,
        code: r.code,
        params,
        since,
        checkedAt: now,
      },
      update: { group: r.group, status: r.status, code: r.code, params, since, checkedAt: now },
    });
    if (r.status === 'CRIT') {
      const cutoff = new Date(now.getTime() - cooldownH * 3600_000);
      const n = await prisma.monitorState.updateMany({
        where: {
          key: r.key,
          subject: r.subject,
          OR: [{ lastAlertAt: null }, { lastAlertAt: { lte: cutoff } }],
        },
        data: { lastAlertAt: now },
      });
      if (n.count === 1) {
        await domainEvents.emit('monitor.alert_raised', {
          checkKey: r.key,
          subject: r.subject,
          group: r.group,
          code: r.code,
          params: r.params ?? {},
        });
      }
    } else {
      const n = await prisma.monitorState.updateMany({
        where: { key: r.key, subject: r.subject, lastAlertAt: { not: null } },
        data: { lastAlertAt: null },
      });
      if (n.count === 1) {
        await domainEvents.emit('monitor.alert_resolved', { checkKey: r.key, subject: r.subject });
      }
    }
  }
}

async function countsNow(): Promise<{ crit: number; warn: number }> {
  const rows = await prisma.monitorState.groupBy({ by: ['status'], _count: { _all: true } });
  const get = (s: CheckStatus) => rows.find((r) => r.status === s)?._count._all ?? 0;
  return { crit: get('CRIT'), warn: get('WARN') };
}

/** `monitor:run` (7.7.4): hamma tekshiruv, 5 tadan parallel. */
export async function runMonitor(now = new Date()): Promise<{ crit: number; warn: number }> {
  if (!(await getState<string>('monitor.firstRunAt'))) {
    await setState('monitor.firstRunAt', now.toISOString());
  }
  const checks = listHealthChecks();
  const rows: Row[] = [];
  let i = 0;
  const workers = Array.from(
    { length: Math.min(monitorConfig.concurrency, checks.length) },
    async () => {
      while (i < checks.length) {
        const c = checks[i++]!;
        rows.push(...(await runOneCheck(c, now)));
      }
    },
  );
  await Promise.all(workers);
  await applyResults(rows, now);
  // Ro'yxatdan chiqarilgan tekshiruv va yo'qolgan ob'ekt (subject) yozuvlari tozalanadi (7.11.1).
  const keys = checks.map((c) => c.key);
  await prisma.monitorState.deleteMany({ where: { key: { notIn: keys } } });
  const ran = new Map<string, string[]>();
  for (const r of rows) ran.set(r.key, [...(ran.get(r.key) ?? []), r.subject]);
  for (const [key, subjects] of ran) {
    await prisma.monitorState.deleteMany({ where: { key, subject: { notIn: subjects } } });
  }
  const counts = await countsNow();
  const last = await getState<{ crit: number; warn: number }>('monitor.counts');
  if (!last || last.crit !== counts.crit || last.warn !== counts.warn) {
    await setState('monitor.counts', counts);
    emitTo(rooms.admins, 'monitor.updated', counts);
  }
  await setState('monitor.lastRunAt', now.toISOString());
  return counts;
}

// --- Jonli `core.worker` (7.7.4) ---

export async function workerHeartbeatAge(now = Date.now()): Promise<number | null> {
  const v = await redis.get(HEARTBEAT_KEY);
  if (!v) return null;
  return Math.max(0, now - Number(v));
}

export async function workerCheckResult(): Promise<CheckResult> {
  const age = await workerHeartbeatAge();
  if (age === null) return { status: 'CRIT', code: 'WORKER_DOWN', params: { ageSec: null } };
  const ageSec = Math.round(age / 1000);
  return age > monitorConfig.workerStaleMs
    ? { status: 'CRIT', code: 'WORKER_DOWN', params: { ageSec } }
    : { status: 'OK', code: 'OK', params: { ageSec } };
}

export async function writeHeartbeat(): Promise<void> {
  await redis.set(HEARTBEAT_KEY, String(Date.now()), 'EX', 24 * 3600);
}

/**
 * Watchdog (7.7.4): har API nusxasida har 60 soniyada, Redis qulfi bilan bittasi ishlaydi.
 * Yurak urishi 3 daqiqadan eski bo'lsa `core.worker` CRIT ogohlantirish yo'lidan o'tadi.
 */
export async function watchdogTick(now = new Date()): Promise<boolean> {
  const got = await redis.set('lock:monitor:watchdog', '1', 'EX', 55, 'NX');
  if (got !== 'OK') return false;
  const age = await workerHeartbeatAge(now.getTime());
  if (age !== null && age <= monitorConfig.watchdogStaleMs) return false;
  await applyResults(
    [
      {
        key: 'core.worker',
        subject: '',
        group: 'core',
        status: 'CRIT',
        code: 'WORKER_DOWN',
        params: { ageSec: age === null ? null : Math.round(age / 1000) },
      },
    ],
    now,
  );
  return true;
}

export function startWatchdog(intervalMs = 60_000): () => void {
  const t = setInterval(() => {
    watchdogTick().catch((err: unknown) => logger.error({ err }, 'monitor watchdog xato'));
  }, intervalMs);
  t.unref();
  return () => clearInterval(t);
}

// --- O'qish (7.7.8) ---

export interface StatusItem {
  key: string;
  subject: string;
  group: string;
  status: CheckStatus;
  code: string;
  params: unknown;
  since: Date;
  checkedAt: Date;
  ignorable: boolean;
  ignored: boolean;
}

export async function getStatus() {
  const [rows, ignored, interval, worker] = await Promise.all([
    prisma.monitorState.findMany(),
    ignoredSet(),
    getSetting('monitor.intervalMinutes'),
    workerCheckResult(),
  ]);
  const registry = new Map(listHealthChecks().map((c) => [c.key, c]));
  const now = new Date();
  const items: StatusItem[] = rows.map((r) => {
    const ignorable = registry.get(r.key)?.ignorable ?? false;
    const ign = ignorable && isIgnored(ignored, r.key, r.subject);
    return {
      key: r.key,
      subject: r.subject,
      group: r.group,
      status: ign ? 'OFF' : r.status,
      code: ign ? 'IGNORED' : r.code,
      params: ign ? null : r.params,
      since: r.since,
      checkedAt: r.checkedAt,
      ignorable,
      ignored: ign,
    };
  });
  // `core.worker` jonli: bazadagi eski qiymat emas.
  if (registry.has('core.worker')) {
    const old = items.find((x) => x.key === 'core.worker' && x.subject === '');
    const live: StatusItem = {
      key: 'core.worker',
      subject: '',
      group: 'core',
      status: worker.status,
      code: worker.code,
      params: worker.params ?? null,
      since: old && old.status === worker.status ? old.since : now,
      checkedAt: now,
      ignorable: false,
      ignored: false,
    };
    if (old) Object.assign(old, live);
    else items.push(live);
  }
  items.sort(
    (a, b) =>
      RANK[a.status] - RANK[b.status] ||
      a.key.localeCompare(b.key) ||
      a.subject.localeCompare(b.subject),
  );
  const checkedAt = rows.reduce<Date | null>(
    (m, r) => (!m || r.checkedAt > m ? r.checkedAt : m),
    null,
  );
  const stale = !checkedAt || now.getTime() - checkedAt.getTime() > 2 * interval * 60_000;
  const crit = items.filter((x) => x.status === 'CRIT').length;
  const warn = items.filter((x) => x.status === 'WARN').length;
  const ok = items.filter((x) => x.status === 'OK').length;
  return {
    checkedAt,
    stale,
    overall: crit ? 'CRIT' : warn ? 'WARN' : 'OK',
    counts: { crit, warn, ok },
    items,
  };
}

export async function getSummary() {
  const s = await getStatus();
  return {
    overall: s.overall,
    crit: s.counts.crit,
    warn: s.counts.warn,
    stale: s.stale,
    top: s.items.filter((x) => x.status === 'CRIT' || x.status === 'WARN').slice(0, 5),
  };
}

/** 7.7.7: «Kuzatmaslik» faqat `monitor.ignored` sozlamasida, settings servisi orqali (audit bilan). */
export async function setIgnored(
  actor: Actor,
  i: { key: string; subject?: string; ignored: boolean },
): Promise<{ ignored: string[] }> {
  const check = listHealthChecks().find((c) => c.key === i.key);
  if (!check) throw new AppError('MONITOR_CHECK_UNKNOWN');
  if (!check.ignorable) throw new AppError('MONITOR_NOT_IGNORABLE');
  const entry = i.subject ? `${i.key}#${i.subject}` : i.key;
  const cur = await getSetting('monitor.ignored');
  const next = i.ignored ? [...new Set([...cur, entry])] : cur.filter((x) => x !== entry);
  if (next.length !== cur.length || next.some((x, k) => x !== cur[k])) {
    await updateSettings(
      [{ key: 'monitor.ignored', scope: 'GLOBAL', value: next }],
      metaOf(actor),
      {
        internal: true,
      },
    );
  }
  // Kuzatuvga qaytarilganda keyingi CRIT darhol xabar bersin.
  if (!i.ignored) {
    await prisma.monitorState.updateMany({
      where: { key: i.key, ...(i.subject ? { subject: i.subject } : {}) },
      data: { lastAlertAt: null },
    });
  }
  return { ignored: next };
}

/** `GET /system/cleanup` (7.11.3). */
export async function listCleanup() {
  const jobs = listCleanupJobs();
  const keys = jobs.map((j) => j.key);
  const last = keys.length
    ? await prisma.$queryRaw<
        Array<{ key: string; ranAt: Date; deleted: number; error: string | null }>
      >`
        SELECT DISTINCT ON (key) key, "ranAt", deleted, error FROM "CleanupRun"
        WHERE key = ANY(${keys}::text[]) ORDER BY key, "ranAt" DESC`
    : [];
  const map = new Map(last.map((r) => [r.key, r]));
  return {
    items: jobs
      .sort((a, b) => a.module - b.module || a.key.localeCompare(b.key))
      .map((j) => {
        const r = map.get(j.key);
        return {
          key: j.key,
          module: j.module,
          everyHours: j.everyHours,
          description: j.description,
          lastRunAt: r?.ranAt ?? null,
          deleted: r?.deleted ?? null,
          error: r?.error ?? null,
        };
      }),
  };
}
