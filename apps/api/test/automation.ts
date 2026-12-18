import { performance } from 'node:perf_hooks';
import type { Worker } from 'bullmq';
import { vi } from 'vitest';
import { startTaskWorkers } from '../src/jobs/tasks.js';
import { registerAiProvider, type AiProvider, type AiTask } from '../src/lib/ai.js';
import type { DomainEventName, DomainEvents } from '../src/lib/domainEvents.js';
import { prisma } from '../src/lib/prisma.js';
import { getNamedQueue, getQueue, QUEUES } from '../src/lib/queue.js';
import { registerSmsService, type SmsKind, type SmsService } from '../src/lib/sms.js';
import { localDate, zonedTimeToUtc } from '../src/lib/time.js';
import { registerAutomation } from '../src/modules/automation/automation.listeners.js';
import { dispatchAutomationEvent } from '../src/modules/automation/engine/dispatch.js';
import { ruleJobId, ruleQueueName } from '../src/modules/automation/engine/queues.js';
import { getRule, listRules } from '../src/modules/automation/engine/registry.js';
import { processRuleJob, runFlush, runScheduled } from '../src/modules/automation/engine/runner.js';
import { ensureRuleRows } from '../src/modules/automation/engine/state.js';
import { registerCrm } from '../src/modules/clients/crm.listeners.js';
import {
  registerExternalNotifier,
  type ExternalMessage,
} from '../src/modules/notifications/external.js';
import { registerSales } from '../src/modules/sales/sales.listeners.js';
import { registerStaff } from '../src/modules/staff/staff.listeners.js';
import { registerTasks } from '../src/modules/tasks/tasks.listeners.js';
import { seedConv, startConvWorkers } from './conv.js';

/**
 * 6-modul testlari uchun yordamchilar. Vaqt: `fakeNow()` (`Date` soxta, taymerlar haqiqiy).
 * Qoida job'lari worker'siz: `jobOf` bilan navbatdan o'qiladi va `runJob` bilan bajariladi
 * (kechiktirilgan job'ni kutmasdan). Haqiqiy BullMQ yo'li dvigatel testlarida.
 */

export const TZ = 'Asia/Tashkent';

/** `beforeAll`: 1–5 va 6-modul tinglovchilari, domen hodisalari va vazifa worker'lari. */
export function startAutomationTestWorkers(): Worker[] {
  registerCrm();
  registerTasks();
  registerSales();
  registerStaff();
  registerAutomation();
  return [...startConvWorkers({ domainEvents: true }), ...startTaskWorkers({ maintenance: false })];
}

/** `beforeEach`: bosqichlar, TEST kanali, `AutomationRule` qatorlari (standart holat). */
export async function seedAutomation(): Promise<void> {
  await seedConv();
  await ensureRuleRows(listRules());
  tg.length = 0;
  smsSent.length = 0;
  registerExternalNotifier(telegramFake);
  registerSmsService(null);
  registerAiProvider(null);
}

// --- Vaqt ---

/** Mahalliy (Toshkent) vaqt: `at('2026-12-18', '10:00')`. */
export const at = (date: string, time: string) => zonedTimeToUtc(date, time, TZ);
export const localDay = (d: Date = new Date()) => localDate(d, TZ);

/** Soxta soat: faqat `Date` (BullMQ va `setTimeout` haqiqiy qoladi). */
export function fakeNow(d: Date | string): Date {
  const t = typeof d === 'string' ? new Date(d) : d;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(t);
  return t;
}

export const minutes = (n: number) => n * 60_000;
export const plus = (d: Date, ms: number) => new Date(d.getTime() + ms);

/** `Date` soxta bo'lsa ham ishlaydigan kutish (`performance.now`). */
export async function waitUntil(
  fn: () => Promise<boolean> | boolean,
  timeoutMs = 5000,
): Promise<void> {
  const start = performance.now();
  for (;;) {
    if (await fn()) return;
    if (performance.now() - start > timeoutMs) throw new Error('waitUntil: vaqt tugadi');
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** Domen hodisalari navbati bo'shaguncha kutish (async tinglovchilar, shu jumladan 6-modul). */
export async function settle(timeoutMs = 8000): Promise<void> {
  const q = getQueue(QUEUES.domainEvents);
  await waitUntil(async () => {
    const c = await q.getJobCounts('waiting', 'active', 'delayed', 'prioritized');
    return (c.waiting ?? 0) + (c.active ?? 0) + (c.delayed ?? 0) + (c.prioritized ?? 0) === 0;
  }, timeoutMs);
}

// --- Qoidalar ---

export function ruleDef(key: string) {
  const d = getRule(key);
  if (!d) throw new Error(`qoida yo'q: ${key}`);
  return d;
}

/** Qoidani yoqish/o'chirish (`enabledAt` — berilgan yoki hozir). */
export async function setRule(
  key: string,
  o: { enabled?: boolean; enabledAt?: Date | null; dryRun?: boolean } = {},
): Promise<void> {
  await prisma.automationRule.update({
    where: { key },
    data: {
      ...(o.enabled !== undefined ? { enabled: o.enabled } : {}),
      ...(o.enabledAt !== undefined
        ? { enabledAt: o.enabledAt }
        : o.enabled
          ? { enabledAt: new Date() }
          : {}),
      ...(o.dryRun !== undefined ? { dryRun: o.dryRun } : {}),
    },
  });
}

/** Hodisani to'g'ridan-to'g'ri 6-modul tarqatuvchisiga berish (navbatsiz). */
export function dispatch<E extends DomainEventName>(event: E, payload: DomainEvents[E]) {
  return dispatchAutomationEvent(event, payload);
}

/** Navbatdagi job (`{ruleKey}.{dedupeKey}`) va uning vaqti. */
export async function jobOf(key: string, dedupeKey: string) {
  const job = await getNamedQueue(ruleQueueName(key)).getJob(ruleJobId(key, dedupeKey));
  if (!job) return null;
  return {
    job,
    dueAt: new Date(job.timestamp + (job.opts.delay ?? 0)),
    data: job.data as { ruleKey: string; dedupeKey: string; data: Record<string, unknown> },
  };
}

/** Qoida navbatidagi hamma job'lar (worker'siz testlarda). */
export async function jobsOf(key: string) {
  const jobs = await getNamedQueue(ruleQueueName(key)).getJobs([
    'delayed',
    'waiting',
    'prioritized',
  ]);
  return jobs.filter((j) => j.name === 'job');
}

/**
 * Job'ni hozir bajarish (worker'siz). `now` berilsa soat shu vaqtga qo'yiladi. Natija:
 * `{ rescheduleAt }` (oyna tashqarisi) yoki `null`. Bajarilgan job navbatdan olib tashlanadi.
 */
export async function runJob(key: string, dedupeKey: string, now?: Date) {
  const j = await jobOf(key, dedupeKey);
  if (!j) throw new Error(`job yo'q: ${ruleJobId(key, dedupeKey)}`);
  if (now) fakeNow(now);
  const out = await processRuleJob(ruleDef(key), j.data);
  if (!out) await j.job.remove().catch(() => undefined);
  return out;
}

/** Rejali o'tish (SWEEP/DUE_SCAN/CRON) — worker'siz. */
export function runSweep(key: string, trigger: 'SCHEDULE' | 'MANUAL' | 'RECONCILE' = 'SCHEDULE') {
  return runScheduled(ruleDef(key), trigger, trigger === 'MANUAL' ? { unlimited: true } : {});
}

/** Bufer flush (6.5.5) — 60 soniya kutmasdan. */
export function flushNow(key: string) {
  return runFlush(ruleDef(key));
}

export const firings = (ruleKey?: string) =>
  prisma.ruleFiring.findMany({
    where: ruleKey ? { ruleKey } : {},
    orderBy: { id: 'asc' },
  });

// --- Tashqi xizmatlar soxtalari ---

/** Telegram (3-modul `registerExternalNotifier`, 9-modul o'rniga). */
export const tg: Array<{ userId: string; msg: ExternalMessage; dedupeKey?: string }> = [];
export const telegramFake = {
  /** Tarmoqqa chiqmaydi (6.4.9: sandbox'da faqat shunday adapter chaqiriladi). */
  sandboxSafe: true,
  async send(userId: string, msg: ExternalMessage, o: { dedupeKey?: string }) {
    tg.push({ userId, msg, ...(o.dedupeKey ? { dedupeKey: o.dedupeKey } : {}) });
    return 'SENT' as const;
  },
  async isConnected() {
    return true;
  },
};

/** SMS (9-modul `registerSmsService` o'rniga). `result` — keyingi javoblar navbati. */
export const smsSent: Array<{ kind: SmsKind; refId: string; text: string; phone?: string }> = [];
export function installSms(
  o: {
    connected?: boolean;
    result?: (kind: SmsKind) => Awaited<ReturnType<SmsService['sendAutomated']>>;
  } = {},
): SmsService {
  const s: SmsService = {
    sandboxSafe: true,
    isConnected: async () => o.connected ?? true,
    async sendAutomated(kind, input) {
      const r = o.result?.(kind) ?? { status: 'QUEUED' as const };
      if (r.status === 'QUEUED') {
        smsSent.push({
          kind,
          refId: input.refId,
          text: input.text,
          ...(input.phone ? { phone: input.phone } : {}),
        });
      }
      return r;
    },
  };
  registerSmsService(s);
  return s;
}

/** AI (9-modul o'rniga): `run` natijasi berilgan funksiyadan. */
export function installAi(
  run: (task: AiTask, input: unknown) => Record<string, unknown>,
  o: { enabled?: boolean } = {},
): AiProvider {
  const p: AiProvider = {
    isEnabled: async () => o.enabled ?? true,
    run: (async (task: AiTask, input: unknown) => ({
      data: run(task, input),
      usageId: 'test',
      model: 'fake',
    })) as AiProvider['run'],
  };
  registerAiProvider(p);
  return p;
}
