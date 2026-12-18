/* eslint-disable @typescript-eslint/no-explicit-any -- test: javob tanasini tekshirish */
import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { registerReportSection } from '../../lib/registries.js';
import { createUser } from '../../../test/helpers.js';
import { mark, schedule, setSettings } from '../../../test/staff.js';
import { lead } from '../../../test/crm.js';
import {
  at,
  dispatch,
  fakeNow,
  firings,
  ruleDef,
  runSweep,
  seedAutomation,
  settle,
  startAutomationTestWorkers,
  tg,
} from '../../../test/automation.js';
import { getAutomationClientStates } from './index.js';
import { previewRule } from './engine/runner.js';

let workers: Worker[] = [];
beforeAll(() => {
  workers = startAutomationTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedAutomation();
});
afterEach(() => {
  vi.useRealTimers();
});

const D = '2026-12-18'; // juma

function inbound(clientId: string, messageId: string, t: Date) {
  return dispatch('message.received', {
    messageId,
    clientId,
    dealId: null,
    segment: 'RETAIL',
    channel: 'TEST',
    accountId: null,
    identityId: null,
    type: 'TEXT',
    kind: 'MESSAGE',
    textPreview: 'salom',
    occurredAt: t.toISOString(),
    ownerIdAtReceive: null,
    isNewClient: false,
    isNewDeal: false,
  });
}
const MON = '2026-12-21';

describe('daily_summary (6.6.17 a)', () => {
  it("kuniga bir marta; 19:30 dan oldin yo'q; worker 20:10 gacha o'chiq bo'lsa 20:15 da ketadi", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    fakeNow(at(D, '19:25'));
    await runSweep('daily_summary');
    expect(await firings('daily_summary')).toHaveLength(0);

    fakeNow(at(D, '20:15'));
    await runSweep('daily_summary');
    fakeNow(at(D, '20:20'));
    await runSweep('daily_summary');
    const f = await firings('daily_summary');
    expect(f).toHaveLength(1);
    expect(f[0]!.dedupeKey).toBe(D);
    expect(f[0]!.recipientIds).toEqual([admin.id]);
    const sent = tg.filter((x) => x.msg.code === 'automation.daily_summary');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.userId).toBe(admin.id);
    const p = sent[0]!.msg.params as Record<string, any>;
    expect(p.date).toBe(D);
    expect(p.leads.RETAIL).toBeDefined();
    expect(p.unanswered.WHOLESALE).toEqual({ today: 0, total: 0 });
    expect(Array.isArray(p.employees)).toBe(true);

    // ertasi kuni yana bitta
    fakeNow(at('2026-12-19', '19:31'));
    await runSweep('daily_summary');
    expect(await firings('daily_summary')).toHaveLength(2);
  });

  it("7-modul bo'limi yo'q → bo'limsiz; bor bo'lsa qo'shiladi; xato bergan bo'lim hisobotni to'xtatmaydi", async () => {
    await createUser({ role: 'ADMIN' });
    fakeNow(at(D, '19:40'));
    await runSweep('daily_summary');
    let p = tg.at(-1)!.msg.params as Record<string, any>;
    expect(p.sections).toEqual({});

    const off1 = registerReportSection('daily_summary', 'dailyEmployees', async () => ({ x: 1 }));
    const off2 = registerReportSection('daily_summary', 'broken', async () => {
      throw new Error('boom');
    });
    try {
      fakeNow(at('2026-12-19', '19:40'));
      await runSweep('daily_summary');
      p = tg.at(-1)!.msg.params as Record<string, any>;
      expect(p.sections).toEqual({ dailyEmployees: { x: 1 } });
    } finally {
      off1();
      off2();
    }
  });

  it('javobsizlar: proyeksiyadan, bugungi va jami', async () => {
    await createUser({ role: 'ADMIN' });
    const r = await lead({ targetStage: 'FIRST' });
    await settle();
    await inbound(r.client.id, '0194f000-0000-7000-8000-000000000001', at(D, '12:00'));
    fakeNow(at(D, '19:45'));
    await runSweep('daily_summary');
    const p = tg.at(-1)!.msg.params as Record<string, any>;
    expect(p.unanswered.RETAIL).toEqual({ today: 1, total: 1 });
  });

  it("adminlar yo'q → yuborilmaydi", async () => {
    fakeNow(at(D, '19:45'));
    await runSweep('daily_summary');
    expect(await firings('daily_summary')).toHaveLength(0);
  });
});

describe('morning_plan (6.6.17 b)', () => {
  it("har xodimga bitta, oyna tashqarisida yo'q; AI yo'q → standart maslahatlar", async () => {
    await setSettings({
      'automation.reports': {
        dailySummaryAt: '19:30',
        morningPlanWindow: { start: '09:00', end: '11:00' },
        teamDigestWindow: { start: '10:30', end: '12:00' },
        fallbackTips: { uz: ['Mijozga qayta qo‘ng‘iroq qiling'], ru: ['Перезвоните клиенту'] },
      },
    });
    const op1 = await createUser({ role: 'OPERATOR' });
    const op2 = await createUser({ role: 'OPERATOR' });
    const admin = await createUser({ role: 'ADMIN' });
    fakeNow(at(D, '08:55'));
    await runSweep('morning_plan');
    expect(await firings('morning_plan')).toHaveLength(0);

    fakeNow(at(D, '09:05'));
    await runSweep('morning_plan');
    fakeNow(at(D, '09:10'));
    await runSweep('morning_plan');
    const f = await firings('morning_plan');
    expect(f.map((x) => x.dedupeKey).sort()).toEqual([`${op1.id}.${D}`, `${op2.id}.${D}`].sort());
    const sent = tg.filter((x) => x.msg.code === 'automation.morning_plan');
    expect(sent.map((x) => x.userId).sort()).toEqual([op1.id, op2.id].sort());
    expect(sent.some((x) => x.userId === admin.id)).toBe(false);
    const p = sent[0]!.msg.params as Record<string, any>;
    expect(p.isMonday).toBe(false);
    expect(p.fallbackTips).toEqual(['Mijozga qayta qo‘ng‘iroq qiling']);
    expect(p.tasks).toEqual({ today: [], overdue: [] });
  });

  it("dushanba — weekCompare bo'limi; strategy bo'lsa standart maslahat yo'q", async () => {
    const op = await createUser({ role: 'OPERATOR' });
    const offW = registerReportSection('morning_plan', 'weekCompare', async (c) =>
      new Date(`${c.date}T12:00:00Z`).getUTCDay() === 1 ? { userId: c.userId } : null,
    );
    const offS = registerReportSection('morning_plan', 'strategy', async () => ({ text: 'AI' }));
    try {
      fakeNow(at(MON, '09:30'));
      await runSweep('morning_plan');
      const p = tg.find((x) => x.userId === op.id)!.msg.params as Record<string, any>;
      expect(p.isMonday).toBe(true);
      expect(p.sections.weekCompare).toEqual({ userId: op.id });
      expect(p.fallbackTips).toBeNull();
    } finally {
      offW();
      offS();
    }
  });
});

describe('team_digest (6.6.17 c)', () => {
  it("10:30–12:00 oynasida adminlarga bir marta, davomat bo'limi bilan", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const op = await createUser({ role: 'OPERATOR' });
    await schedule(op.id);
    fakeNow(at(D, '10:20'));
    await runSweep('team_digest');
    expect(await firings('team_digest')).toHaveLength(0);
    fakeNow(at(D, '10:35'));
    await runSweep('team_digest');
    await runSweep('team_digest');
    const sent = tg.filter((x) => x.msg.code === 'automation.team_digest');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.userId).toBe(admin.id);
    expect((sent[0]!.msg.params as Record<string, any>).attendance).toBeDefined();
  });
});

describe('attendance_staff_not_started (6.6.20)', () => {
  it('kelmagan xodimga bir marta; «keldi» belgilangan xodimga yuborilmaydi', async () => {
    const a = await createUser({ role: 'OPERATOR' });
    const b = await createUser({ role: 'OPERATOR' });
    await schedule(a.id, { start: '09:00' });
    await schedule(b.id, { start: '09:00' });
    await mark(b.id, D, '08:55', 'IN');
    fakeNow(at(D, '09:03'));
    await runSweep('attendance_staff_not_started');
    expect(await firings('attendance_staff_not_started')).toHaveLength(0);

    fakeNow(at(D, '09:10'));
    await runSweep('attendance_staff_not_started');
    fakeNow(at(D, '09:15'));
    await runSweep('attendance_staff_not_started');
    const f = await firings('attendance_staff_not_started');
    expect(f.map((x) => x.dedupeKey)).toEqual([`${a.id}.${D}`]);
    expect(tg.filter((x) => x.msg.code === 'attendance.not_started').map((x) => x.userId)).toEqual([
      a.id,
    ]);
  });
});

describe('housekeeping (6.6.18)', () => {
  it("eski RuleRun/RuleFiring o'chiriladi, yangilari qoladi; tozalash jurnaliga yoziladi", async () => {
    const now = at(D, '03:30');
    const old = new Date(now.getTime() - 100 * 86_400_000);
    await prisma.ruleRun.createMany({
      data: [
        { ruleKey: 'daily_summary', trigger: 'SCHEDULE', status: 'OK', startedAt: old },
        { ruleKey: 'daily_summary', trigger: 'SCHEDULE', status: 'OK', startedAt: now },
      ],
    });
    await prisma.ruleFiring.createMany({
      data: [
        {
          ruleKey: 'daily_summary',
          dedupeKey: 'old',
          status: 'DONE',
          action: 'REPORT',
          firedAt: old,
        },
        {
          ruleKey: 'daily_summary',
          dedupeKey: 'new',
          status: 'DONE',
          action: 'REPORT',
          firedAt: now,
        },
      ],
    });
    fakeNow(now);
    await runSweep('housekeeping');
    expect(await prisma.ruleRun.count({ where: { startedAt: old } })).toBe(0);
    expect((await firings('daily_summary')).map((f) => f.dedupeKey)).toEqual(['new']);
    const rep = await prisma.cleanupRun.findFirst({ where: { key: '6.housekeeping' } });
    expect(rep?.deleted).toBe(2);
  });
});

describe('housekeeping va state_reconcile: oldindan ko‘rish hech narsa o‘zgartirmaydi (tekshiruv)', () => {
  it('preview eski yozuvlarni o‘chirmaydi va proyeksiyani tiklamaydi (6.4.9-3)', async () => {
    const now = at(D, '03:30');
    const old = new Date(now.getTime() - 100 * 86_400_000);
    await prisma.ruleRun.create({
      data: { ruleKey: 'daily_summary', trigger: 'SCHEDULE', status: 'OK', startedAt: old },
    });
    await prisma.ruleFiring.create({
      data: {
        ruleKey: 'daily_summary',
        dedupeKey: 'old',
        status: 'DONE',
        action: 'REPORT',
        firedAt: old,
      },
    });
    const r = await lead({ targetStage: 'FIRST' });
    await settle();
    await prisma.client.update({ where: { id: r.client.id }, data: { lastMessageAt: now } });
    await prisma.automationClientState.deleteMany({ where: { clientId: r.client.id } });
    fakeNow(now);
    await previewRule(ruleDef('housekeeping'));
    await previewRule(ruleDef('state_reconcile'));
    expect(await prisma.ruleRun.count({ where: { startedAt: old } })).toBe(1);
    expect(await prisma.ruleFiring.count({ where: { dedupeKey: 'old' } })).toBe(1);
    expect(await getAutomationClientStates([r.client.id])).toHaveLength(0);
  });
});

describe('state_reconcile (6.4.11) va getAutomationClientStates', () => {
  it("proyeksiya qatori yo'qolsa qayta quriladi; kontrakt servisi holatni beradi", async () => {
    const r = await lead({ targetStage: 'FIRST' });
    await settle();
    const t = at(D, '11:00');
    await prisma.client.update({ where: { id: r.client.id }, data: { lastMessageAt: t } });
    await inbound(r.client.id, '0194f000-0000-7000-8000-000000000002', t);
    let s = await getAutomationClientStates([r.client.id]);
    expect(s[0]?.awaitingSince?.toISOString()).toBe(t.toISOString());

    await prisma.automationClientState.deleteMany({ where: { clientId: r.client.id } });
    fakeNow(at(D, '04:00'));
    await runSweep('state_reconcile');
    s = await getAutomationClientStates([r.client.id]);
    expect(s).toHaveLength(1);
  });
});
