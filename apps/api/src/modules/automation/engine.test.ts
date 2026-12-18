import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { isWithin, nextLocalTime, tomorrowAt, zonedTimeToUtc } from '../../lib/time.js';
import { createUser, createAndLogin } from '../../../test/helpers.js';
import { lead } from '../../../test/crm.js';
import { inbound, sendAs, waitStatus } from '../../../test/conv.js';
import { setSettings } from '../../../test/staff.js';
import {
  at,
  firings,
  jobOf,
  ruleDef,
  seedAutomation,
  setRule,
  settle,
  telegramFake,
  startAutomationTestWorkers,
  waitUntil,
} from '../../../test/automation.js';
import { registerChannelAdapter } from '../conversations/channels.js';
import { registerExternalNotifier, notifyUserExternal } from '../notifications/external.js';
import { registerSmsService, sms } from '../../lib/sms.js';
import { transaction } from '../../lib/prisma.js';
import { testChannelAdapter } from '../conversations/testChannel.adapter.js';
import { upsertAutoTask } from '../tasks/auto.service.js';
import { invalidatePanel, listRulesPanel } from './automation.service.js';
import { syncSchedules } from './engine/bootstrap.js';
import { ruleQueueName, scheduleRuleJob } from './engine/queues.js';
import { processRuleJob, runScheduled } from './engine/runner.js';
import { getNamedQueue } from '../../lib/queue.js';
import { registerRule, type RuleDefinition } from './index.js';

/**
 * 6.15 «Dvigatel»: idempotentlik, poyga, qulf, PARTIAL, 3 FAILED → ERROR, quruq rejim,
 * sandbox, vaqt funksiyalari, vaqt zonasi o'zgarishi. Sinov qoidalari `registerRule` orqali
 * (9-modul `coach_daily` kabi ommaviy kontrakt).
 */

const mode = {
  actionCalls: 0,
  crash: false,
  failClient: null as string | null,
  failRun: false,
  gate: null as Promise<void> | null,
  depError: null as string | null,
  clients: [] as string[],
  ownerId: null as string | null,
};

const probeJob: RuleDefinition = {
  key: 'zz_probe_job',
  group: 'LEADS',
  segments: ['RETAIL'],
  mechanism: 'DELAYED',
  defaultEnabled: true,
  async onJob(job, ctx) {
    if (mode.depError) throw Object.assign(new Error('dep'), { code: mode.depError });
    const clientId = job.data.clientId as string;
    await ctx.fire({ dedupeKey: job.dedupeKey, action: 'TASK', clientId }, async (tx, firingId) => {
      mode.actionCalls += 1;
      const r = await upsertAutoTask(
        {
          clientId,
          kind: 'AWAITING_REPLY',
          dueAt: ctx.now,
          line: { code: 'task.auto.awaiting_reply' },
          actorType: 'SYSTEM',
          ownerId: mode.ownerId!,
          source: { ruleKey: ctx.key, firingId },
        },
        { tx },
      );
      if (mode.crash) throw new Error('worker o‘ldi');
      return { taskId: r.task?.id ?? null };
    });
  },
};

const probeSweep: RuleDefinition = {
  key: 'zz_probe_sweep',
  group: 'LEADS',
  segments: ['RETAIL'],
  mechanism: 'SWEEP',
  defaultEnabled: true,
  async run(ctx) {
    if (mode.gate) await mode.gate;
    if (mode.failRun) throw new Error('sweep xato');
    for (const clientId of mode.clients) {
      ctx.count('scanned');
      await ctx.fire({ dedupeKey: clientId, action: 'NOTIFY', clientId }, async () => {
        if (clientId === mode.failClient) throw new Error('bitta mijoz xato');
        return {};
      });
    }
  },
};

/** Birlashtiriladigan job (ai_stage_advance, ai_extract kabi): bajarilayotganda hodisa keladi. */
const coalesceRuns: string[] = [];
const probeCoalesce: RuleDefinition = {
  key: 'zz_probe_coalesce',
  group: 'LEADS',
  segments: ['RETAIL'],
  mechanism: 'EVENT',
  defaultEnabled: true,
  async onJob(job, ctx) {
    coalesceRuns.push(job.dedupeKey);
    // Birinchi bajarilish paytida yangi hodisa keldi (BullMQ `active` job'ga `add`ni tashlaydi).
    if (coalesceRuns.length === 1) {
      await scheduleRuleJob(ctx.key, job.dedupeKey, ctx.now, {}, { coalesce: true });
    }
  },
};

let workers: Worker[] = [];
const offs: Array<() => void> = [];
beforeAll(() => {
  workers = startAutomationTestWorkers();
  offs.push(registerRule(probeJob), registerRule(probeSweep), registerRule(probeCoalesce));
});
afterAll(async () => {
  offs.forEach((f) => f());
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedAutomation();
  Object.assign(mode, {
    actionCalls: 0,
    crash: false,
    failClient: null,
    failRun: false,
    gate: null,
    depError: null,
    clients: [],
    ownerId: null,
  });
});
afterEach(() => {
  vi.useRealTimers();
});

async function clientIds(n: number): Promise<string[]> {
  const out: string[] = [];
  mode.ownerId ??= (await createUser({ role: 'OPERATOR' })).id;
  for (let i = 0; i < n; i++) out.push((await lead({ targetStage: 'FIRST' })).client.id);
  await settle();
  return out;
}

const jobData = (clientId: string) => ({
  ruleKey: probeJob.key,
  dedupeKey: clientId,
  data: { clientId },
});

describe('dvigatel: idempotentlik va poyga (6.4.5)', () => {
  it('bir job ikki marta va ikki parallel → bitta RuleFiring, bitta vazifa', async () => {
    const [c] = await clientIds(1);
    const def = ruleDef(probeJob.key);
    await Promise.all([processRuleJob(def, jobData(c!)), processRuleJob(def, jobData(c!))]);
    await processRuleJob(def, jobData(c!));
    expect(mode.actionCalls).toBe(1);
    const f = await firings(probeJob.key);
    expect(f).toHaveLength(1);
    expect(f[0]!.status).toBe('DONE');
    expect(await prisma.task.count({ where: { clientId: c!, autoKind: 'AWAITING_REPLY' } })).toBe(
      1,
    );
  });

  it('job ikki marta navbatga qo‘yilsa — bitta job (deterministik jobId)', async () => {
    const [c] = await clientIds(1);
    const t = new Date(Date.now() + 60_000);
    await scheduleRuleJob(probeJob.key, c!, t, { clientId: c! });
    await scheduleRuleJob(probeJob.key, c!, t, { clientId: c! });
    const jobs = await getNamedQueue(ruleQueueName(probeJob.key)).getJobs(['delayed']);
    expect(jobs.filter((j) => j.name === 'job')).toHaveLength(1);
    expect(await jobOf(probeJob.key, c!)).not.toBeNull();
  });

  it('harakat o‘rtasida xato (commit bo‘lmagan) → qayta urinishda bir marta bajariladi', async () => {
    const [c] = await clientIds(1);
    const def = ruleDef(probeJob.key);
    mode.crash = true;
    await expect(processRuleJob(def, jobData(c!), { attempt: 1, attempts: 3 })).rejects.toThrow();
    expect(await prisma.task.count({ where: { clientId: c! } })).toBe(0);
    mode.crash = false;
    await processRuleJob(def, jobData(c!), { attempt: 2, attempts: 3 });
    await processRuleJob(def, jobData(c!), { attempt: 3, attempts: 3 });
    expect(await prisma.task.count({ where: { clientId: c!, autoKind: 'AWAITING_REPLY' } })).toBe(
      1,
    );
    const f = await firings(probeJob.key);
    expect(f).toHaveLength(1);
    expect(f[0]!.status).toBe('DONE');
  });

  it('oxirgi urinish ham xato → GAVE_UP yozuvi', async () => {
    const [c] = await clientIds(1);
    mode.crash = true;
    await expect(processRuleJob(ruleDef(probeJob.key), jobData(c!))).rejects.toThrow();
    const f = await firings(probeJob.key);
    expect(f).toHaveLength(1);
    expect(f[0]!.status).toBe('FAILED');
    expect(f[0]!.reason).toBe('GAVE_UP');
  });

  it('AI_PROVIDER_UNAVAILABLE 5 marta → qoida 15 daqiqaga to‘xtatiladi (6.4.10)', async () => {
    const [c] = await clientIds(1);
    mode.depError = 'AI_PROVIDER_UNAVAILABLE';
    for (let i = 0; i < 5; i++) {
      await expect(
        processRuleJob(ruleDef(probeJob.key), jobData(c!), { attempt: 1, attempts: 5 }),
      ).rejects.toThrow();
    }
    const row = await prisma.automationRule.findUniqueOrThrow({ where: { key: probeJob.key } });
    expect(row.suspendedUntil).not.toBeNull();
    expect(row.suspendReason).toBe('AI_PROVIDER_UNAVAILABLE');
    const out = await processRuleJob(ruleDef(probeJob.key), jobData(c!));
    expect(out?.rescheduleAt.getTime()).toBe(row.suspendedUntil!.getTime());
  });
});

describe('dvigatel: rejali o‘tish (6.4.4, 6.4.10)', () => {
  it('uzoq o‘tish davomida ikkinchisi qulf tufayli boshlanmaydi', async () => {
    let open!: () => void;
    mode.gate = new Promise<void>((r) => (open = r));
    const def = ruleDef(probeSweep.key);
    const first = runScheduled(def, 'SCHEDULE');
    await waitUntil(async () => (await redis.exists(`lock:auto:${probeSweep.key}`)) === 1);
    const second = await runScheduled(def, 'SCHEDULE');
    expect(second.status).toBe('LOCKED');
    open();
    expect((await first).status).toBe('OK');
  });

  it('bitta mijozdagi xato o‘tishni to‘xtatmaydi → PARTIAL', async () => {
    mode.clients = await clientIds(3);
    mode.failClient = mode.clients[1]!;
    const r = await runScheduled(ruleDef(probeSweep.key), 'SCHEDULE');
    expect(r.status).toBe('PARTIAL');
    expect(r.counters).toMatchObject({ affected: 2, failed: 1 });
    const f = await firings(probeSweep.key);
    expect(f.map((x) => x.status).sort()).toEqual(['DONE', 'DONE', 'FAILED']);
    const run = await prisma.ruleRun.findFirstOrThrow({ where: { ruleKey: probeSweep.key } });
    expect(run.status).toBe('PARTIAL');
  });

  it('3 ta ketma-ket FAILED → panelda ERROR, admin bir marta bildirishnoma oladi', async () => {
    const admin = await createUser({ role: 'ADMIN' });
    mode.failRun = true;
    const def = ruleDef(probeSweep.key);
    for (let i = 0; i < 4; i++) {
      expect((await runScheduled(def, 'SCHEDULE')).status).toBe('FAILED');
    }
    await invalidatePanel();
    const panel = (await listRulesPanel()) as { items: Array<{ key: string; health: string }> };
    expect(panel.items.find((r) => r.key === probeSweep.key)?.health).toBe('ERROR');
    expect(
      await prisma.notification.count({
        where: { userId: admin.id, type: 'AUTOMATION_RULE_FAILING' },
      }),
    ).toBe(1);
    // muvaffaqiyatli o'tish hisoblagichni nolga qaytaradi
    mode.failRun = false;
    await runScheduled(def, 'SCHEDULE');
    const row = await prisma.automationRule.findUniqueOrThrow({ where: { key: probeSweep.key } });
    expect(row.consecutiveFailures).toBe(0);
  });

  it('o‘chiq qoida rejali o‘tishda ishlamaydi, qo‘lda (MANUAL) ishlaydi', async () => {
    mode.clients = await clientIds(1);
    await setRule(probeSweep.key, { enabled: false });
    expect((await runScheduled(ruleDef(probeSweep.key), 'SCHEDULE')).status).toBe('DISABLED');
    expect((await runScheduled(ruleDef(probeSweep.key), 'MANUAL')).status).toBe('OK');
  });
});

describe('dvigatel: birlashtiriladigan job hodisani yo‘qotmaydi (tekshiruv)', () => {
  it('job bajarilayotganda kelgan hodisa — job yana bir marta ishlaydi', async () => {
    coalesceRuns.length = 0;
    const key = probeCoalesce.key;
    await scheduleRuleJob(key, 'deal-1', new Date(), {}, { coalesce: true });
    const j = await jobOf(key, 'deal-1');
    expect(j?.data).toMatchObject({ coalesce: true });
    const first = await processRuleJob(ruleDef(key), j!.data);
    expect(first).not.toBeNull();
    expect(first!.rescheduleAt).toBeInstanceOf(Date);
    const second = await processRuleJob(ruleDef(key), j!.data);
    expect(second).toBeNull();
    expect(coalesceRuns).toEqual(['deal-1', 'deal-1']);
    await j!.job.remove().catch(() => undefined);
  });
});

describe('dvigatel: quruq rejim (6.4.9)', () => {
  it('DRY_RUN yozuvi, vazifa yo‘q; keyin yoqilsa haqiqiy harakat to‘silmaydi', async () => {
    const [c] = await clientIds(1);
    await setRule(probeJob.key, { dryRun: true });
    await processRuleJob(ruleDef(probeJob.key), jobData(c!));
    let f = await firings(probeJob.key);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ status: 'DRY_RUN', dedupeKey: `dry.${c!}` });
    expect(await prisma.task.count({ where: { clientId: c!, autoKind: 'AWAITING_REPLY' } })).toBe(
      0,
    );

    await setRule(probeJob.key, { dryRun: false });
    await processRuleJob(ruleDef(probeJob.key), jobData(c!));
    f = await firings(probeJob.key);
    expect(f.map((x) => x.status).sort()).toEqual(['DONE', 'DRY_RUN']);
    expect(await prisma.task.count({ where: { clientId: c!, autoKind: 'AWAITING_REPLY' } })).toBe(
      1,
    );
  });
});

describe('dvigatel: INTEGRATIONS_MODE=sandbox (6.4.9)', () => {
  it('provayder adapteri chaqirilmaydi, xabar SENT va payload.sandbox = true; firing externalMode', async () => {
    const send = vi.fn((req: Parameters<typeof testChannelAdapter.send>[0]) =>
      testChannelAdapter.send(req),
    );
    registerChannelAdapter({ ...testChannelAdapter, sandboxSafe: false, send });
    try {
      const op = await createAndLogin('OPERATOR');
      const a = await inbound();
      const res = await sendAs(op.accessToken, a.clientId!);
      expect(res.status).toBe(201);
      const m = await waitStatus(res.body.messages[0].id, 'SENT');
      expect((m.payload as Record<string, unknown>).sandbox).toBe(true);
      expect(send).not.toHaveBeenCalled();

      await processRuleJob(ruleDef(probeJob.key), jobData(a.clientId!));
      const f = await firings(probeJob.key);
      expect((f[0]!.data as Record<string, unknown>).externalMode).toBe('SANDBOX');
    } finally {
      registerChannelAdapter(testChannelAdapter);
    }
  });
});

describe('dvigatel: sandbox — Telegram va SMS (6.4.9, tekshiruv)', () => {
  it('ro‘yxatdan o‘tgan haqiqiy Telegram adapteri chaqirilmaydi (faqat jurnal)', async () => {
    const send = vi.fn(async () => 'SENT' as const);
    registerExternalNotifier({ send, isConnected: async () => true });
    try {
      const u = await createUser({ role: 'ADMIN' });
      const r = await notifyUserExternal(u.id, { code: 'automation.daily_summary' });
      expect(r).toBe('SENT');
      await transaction(async (tx) => {
        await notifyUserExternal(u.id, { code: 'automation.daily_summary' }, { tx });
      });
      await new Promise((res) => setTimeout(res, 50));
      expect(send).not.toHaveBeenCalled();
    } finally {
      registerExternalNotifier(telegramFake);
    }
  });

  it('ro‘yxatdan o‘tgan haqiqiy SMS xizmati chaqirilmaydi; sinov soxtasi (sandboxSafe) chaqiriladi', async () => {
    const real = vi.fn(async () => ({ status: 'QUEUED' as const, dispatchId: 'real' }));
    registerSmsService({ isConnected: async () => true, sendAutomated: real });
    try {
      const r = await sms.sendAutomated('ORDER_DELIVERED', { refId: 'x', text: 't' });
      expect(r.status).toBe('QUEUED');
      expect(r.dispatchId).toBeUndefined();
      expect(real).not.toHaveBeenCalled();
      registerSmsService({ sandboxSafe: true, isConnected: async () => true, sendAutomated: real });
      await sms.sendAutomated('ORDER_DELIVERED', { refId: 'x', text: 't' });
      expect(real).toHaveBeenCalledTimes(1);
    } finally {
      registerSmsService(null);
    }
  });
});

describe('vaqt funksiyalari (6.4.8)', () => {
  const TASH = 'Asia/Tashkent';
  const BER = 'Europe/Berlin';
  const night = { start: '20:00', end: '09:00' };

  it('isWithin / nextLocalTime — Toshkent', () => {
    expect(isWithin(night, at('2026-12-18', '23:00'), TASH)).toBe(true);
    expect(isWithin(night, at('2026-12-18', '08:59'), TASH)).toBe(true);
    expect(isWithin(night, at('2026-12-18', '09:00'), TASH)).toBe(false);
    expect(nextLocalTime('10:00', at('2026-12-18', '02:00'), TASH)).toEqual(
      at('2026-12-18', '10:00'),
    );
    expect(nextLocalTime('10:00', at('2026-12-18', '11:00'), TASH)).toEqual(
      at('2026-12-19', '10:00'),
    );
  });

  it('Europe/Berlin — yozgi vaqtga o‘tish kuni (2026-03-29)', () => {
    const b = (d: string, t: string) => zonedTimeToUtc(d, t, BER);
    expect(b('2026-03-29', '10:00').toISOString()).toBe('2026-03-29T08:00:00.000Z');
    expect(nextLocalTime('10:00', b('2026-03-28', '23:00'), BER).toISOString()).toBe(
      '2026-03-29T08:00:00.000Z',
    );
    expect(tomorrowAt('10:00', b('2026-03-28', '11:00'), BER).toISOString()).toBe(
      '2026-03-29T08:00:00.000Z',
    );
    expect(isWithin(night, new Date('2026-03-29T06:59:00Z'), BER)).toBe(true); // 08:59 CEST
    expect(isWithin(night, new Date('2026-03-29T07:00:00Z'), BER)).toBe(false); // 09:00 CEST
    // kuzgi qaytish (2026-10-25): 10:00 CET = 09:00Z
    expect(nextLocalTime('10:00', b('2026-10-25', '01:00'), BER).toISOString()).toBe(
      '2026-10-25T09:00:00.000Z',
    );
  });
});

describe('vaqt zonasi o‘zgarishi (6.4.8)', () => {
  it('company.timezone o‘zgarsa cron rejalar yangi zonada', async () => {
    await syncSchedules(['daily_summary']);
    const q = getNamedQueue(ruleQueueName('daily_summary'));
    expect((await q.getJobScheduler('sched.daily_summary'))?.tz).toBe('Asia/Tashkent');
    await setSettings({ 'company.timezone': 'Europe/Berlin' });
    await waitUntil(
      async () => (await q.getJobScheduler('sched.daily_summary'))?.tz === 'Europe/Berlin',
      8000,
    );
  });
});
