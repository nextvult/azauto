/* eslint-disable @typescript-eslint/no-explicit-any -- test: javob tanasini tekshirish */
import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { setSettings } from '../../../test/staff.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { lead } from '../../../test/crm.js';
import {
  runSweep,
  seedAutomation,
  settle,
  startAutomationTestWorkers,
} from '../../../test/automation.js';

/** 6.8 panel API: har yo'l uchun muvaffaqiyat, 403 (operator), 400 (noto'g'ri ma'lumot). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startAutomationTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});

let admin: { accessToken: string; userId: string };
let op: { accessToken: string; userId: string };
beforeEach(async () => {
  await seedAutomation();
  admin = await createAndLogin('ADMIN');
  op = await createAndLogin('OPERATOR');
});

const A = () => bearer(admin.accessToken);
const O = () => bearer(op.accessToken);
const version = async (key: string) =>
  (await prisma.automationRule.findUniqueOrThrow({ where: { key } })).version;

describe('GET /automation/rules', () => {
  it('200 admin, 403 operator, 401 tokensiz', async () => {
    const r = await api().get('/api/v1/automation/rules').set(A());
    expect(r.status).toBe(200);
    const keys = (r.body.items as Array<{ key: string }>).map((x) => x.key);
    expect(keys).toEqual(
      expect.arrayContaining(['housekeeping', 'silence_15min', 'daily_summary']),
    );
    expect(keys).not.toContain('attendance_field_not_checked_in');
    expect((await api().get('/api/v1/automation/rules').set(O())).status).toBe(403);
    expect((await api().get('/api/v1/automation/rules')).status).toBe(401);
  });

  it("ulanmagan bog'liqlik → INACTIVE va blockedBy", async () => {
    const r = await api().get('/api/v1/automation/rules').set(A());
    const row = (r.body.items as Array<Record<string, any>>).find((x) => x.key === 'form_sms')!;
    expect(row.health).toBe('INACTIVE');
    expect(row.blockedBy).toContain('SMS_NOT_CONNECTED');
  });
});

describe('panel ogohlantirishlari (6.7)', () => {
  it("FOLLOW_UP roli yo'q → follow_up_chain va silence_15min da STAGE_ROLE_MISSING", async () => {
    await prisma.pipelineStage.updateMany({
      where: { segment: 'RETAIL', role: 'FOLLOW_UP' },
      data: { role: null },
    });
    const r = await api().get('/api/v1/automation/rules').set(A());
    for (const key of ['follow_up_chain', 'silence_15min']) {
      const row = (r.body.items as Array<Record<string, any>>).find((x) => x.key === key)!;
      expect(row.warnings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'STAGE_ROLE_MISSING', role: 'FOLLOW_UP' }),
        ]),
      );
    }
  });
});

describe('GET /automation/rules/:key', () => {
  it('200, 404, 400, 403', async () => {
    const r = await api().get('/api/v1/automation/rules/daily_summary').set(A());
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ key: 'daily_summary', runs: [], firings: [] });
    expect(r.body.params).toBeDefined();
    expect((await api().get('/api/v1/automation/rules/no_such_rule').set(A())).status).toBe(404);
    expect((await api().get('/api/v1/automation/rules/Bad-Key!').set(A())).status).toBe(400);
    expect((await api().get('/api/v1/automation/rules/daily_summary').set(O())).status).toBe(403);
  });
});

describe('PATCH /automation/rules/:key', () => {
  it("yoqish: enabledAt yoziladi, audit; eski versiya 409; o'chirib bo'lmaydigan 409; 400; 403", async () => {
    const v = await version('daily_summary');
    const off = await api()
      .patch('/api/v1/automation/rules/daily_summary')
      .set(A())
      .send({ enabled: false, version: v });
    expect(off.status).toBe(200);
    const on = await api()
      .patch('/api/v1/automation/rules/daily_summary')
      .set(A())
      .send({ enabled: true, version: v + 1 });
    expect(on.status).toBe(200);
    const row = await prisma.automationRule.findUniqueOrThrow({ where: { key: 'daily_summary' } });
    expect(row.enabled).toBe(true);
    expect(row.enabledAt).not.toBeNull();
    expect(
      await prisma.auditLog.count({ where: { action: 'automation.rule_update' } }),
    ).toBeGreaterThanOrEqual(2);

    const stale = await api()
      .patch('/api/v1/automation/rules/daily_summary')
      .set(A())
      .send({ enabled: false, version: v });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');

    const locked = await api()
      .patch('/api/v1/automation/rules/housekeeping')
      .set(A())
      .send({ enabled: false, version: await version('housekeeping') });
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe('AUTOMATION_RULE_LOCKED');

    const bad = await api()
      .patch('/api/v1/automation/rules/daily_summary')
      .set(A())
      .send({ enabled: 'ha' });
    expect(bad.status).toBe(400);
    const forbidden = await api()
      .patch('/api/v1/automation/rules/daily_summary')
      .set(O())
      .send({ enabled: false, version: v });
    expect(forbidden.status).toBe(403);
  });

  it('form_sms: shablonlar bo‘sh bo‘lsa yoqib bo‘lmaydi (6.12, tekshiruv)', async () => {
    const empty = await api()
      .patch('/api/v1/automation/rules/form_sms')
      .set(A())
      .send({ enabled: true, version: await version('form_sms') });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(empty.body.error.details.fields).sort()).toEqual([
      'sms.templates.formDay',
      'sms.templates.formNight',
    ]);
    expect(
      (await prisma.automationRule.findUniqueOrThrow({ where: { key: 'form_sms' } })).enabled,
    ).toBe(false);
    await setSettings({
      'sms.templates': {
        formDay: 'Kunduzgi',
        formNight: 'Kechki',
        tgNotFound: '',
        orderDelivered: '',
        padReminder: '',
      },
    });
    const ok = await api()
      .patch('/api/v1/automation/rules/form_sms')
      .set(A())
      .send({ enabled: true, version: await version('form_sms') });
    expect(ok.status).toBe(200);
  });

  it('quruq rejimni yoqish', async () => {
    const r = await api()
      .patch('/api/v1/automation/rules/daily_summary')
      .set(A())
      .send({ dryRun: true, version: await version('daily_summary') });
    expect(r.status).toBe(200);
    expect(
      (await prisma.automationRule.findUniqueOrThrow({ where: { key: 'daily_summary' } })).dryRun,
    ).toBe(true);
  });
});

describe('POST /automation/rules/:key/run va /preview', () => {
  it('rejali qoida → 202 runId; hodisa qoidasi → 400 NOT_RUNNABLE; 400; 403', async () => {
    const r = await api().post('/api/v1/automation/rules/housekeeping/run').set(A());
    expect(r.status).toBe(202);
    expect(r.body.runId).toEqual(expect.any(String));
    const ev = await api().post('/api/v1/automation/rules/missed_call/run').set(A());
    expect(ev.status).toBe(400);
    expect(ev.body.error.code).toBe('AUTOMATION_RULE_NOT_RUNNABLE');
    expect((await api().post('/api/v1/automation/rules/Bad-Key!/run').set(A())).status).toBe(400);
    expect((await api().post('/api/v1/automation/rules/housekeeping/run').set(O())).status).toBe(
      403,
    );
  });

  it('preview: 200 (harakat qilinmaydi), 400, 403', async () => {
    const r = await api().post('/api/v1/automation/rules/daily_summary/preview').set(A());
    expect(r.status).toBe(200);
    expect(r.body).toHaveProperty('items');
    expect(await prisma.ruleFiring.count()).toBe(0);
    expect((await api().post('/api/v1/automation/rules/Bad-Key!/preview').set(A())).status).toBe(
      400,
    );
    expect(
      (await api().post('/api/v1/automation/rules/daily_summary/preview').set(O())).status,
    ).toBe(403);
  });
});

describe('GET stats / runs / firings', () => {
  it('stats: 200, 400 (sana), 403', async () => {
    const r = await api().get('/api/v1/automation/rules/housekeeping/stats').set(A());
    expect(r.status).toBe(200);
    expect(
      (await api().get('/api/v1/automation/rules/housekeeping/stats?date=18-12-2026').set(A()))
        .status,
    ).toBe(400);
    expect((await api().get('/api/v1/automation/rules/housekeeping/stats').set(O())).status).toBe(
      403,
    );
  });

  it("runs: o'tish jurnali, 400, 403", async () => {
    await runSweep('housekeeping', 'MANUAL');
    const r = await api().get('/api/v1/automation/runs?ruleKey=housekeeping').set(A());
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({ ruleKey: 'housekeeping', trigger: 'MANUAL' });
    expect((await api().get('/api/v1/automation/runs?limit=1000').set(A())).status).toBe(400);
    expect((await api().get('/api/v1/automation/runs').set(O())).status).toBe(403);
  });

  it('firings: kursor bilan sahifalash, 400, 403', async () => {
    await prisma.ruleFiring.createMany({
      data: ['a', 'b', 'c'].map((k) => ({
        ruleKey: 'daily_summary',
        dedupeKey: k,
        status: 'DONE' as const,
        action: 'REPORT' as const,
        firedAt: new Date(),
      })),
    });
    const p1 = await api().get('/api/v1/automation/firings?limit=2').set(A());
    expect(p1.status).toBe(200);
    expect(p1.body.items).toHaveLength(2);
    const p2 = await api()
      .get(`/api/v1/automation/firings?limit=2&cursor=${p1.body.nextCursor}`)
      .set(A());
    expect(p2.body.items).toHaveLength(1);
    expect(p2.body.nextCursor).toBeNull();
    expect((await api().get('/api/v1/automation/firings?status=XYZ').set(A())).status).toBe(400);
    expect((await api().get('/api/v1/automation/firings').set(O())).status).toBe(403);
  });
});

describe('GET /clients/:id/automation', () => {
  it('200, 404 (boshqa segment / yo‘q), 400, 403', async () => {
    const r = await lead({ targetStage: 'FIRST' });
    await settle();
    const ok = await api().get(`/api/v1/clients/${r.client.id}/automation`).set(A());
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ firings: [], chain: null });
    const missing = await api()
      .get('/api/v1/clients/0194f000-0000-7000-8000-00000000abcd/automation')
      .set(A());
    expect(missing.status).toBe(404);
    expect((await api().get('/api/v1/clients/not-a-uuid/automation').set(A())).status).toBe(400);
    expect((await api().get(`/api/v1/clients/${r.client.id}/automation`).set(O())).status).toBe(
      403,
    );
  });
});

describe('GET /automation/follow-up-chains', () => {
  it("operator ko'radigan murojaatlar zanjiri; 400; 401", async () => {
    const r = await lead({ targetStage: 'FIRST' });
    await settle();
    const deal = await prisma.deal.findFirstOrThrow({ where: { clientId: r.client.id } });
    await prisma.followUpChain.create({
      data: {
        dealId: deal.id,
        clientId: r.client.id,
        status: 'ACTIVE',
        enteredAt: new Date(),
        anchorAt: new Date(),
        step: 1,
        nextStepAt: new Date(Date.now() + 3600_000),
      },
    });
    const ok = await api().get(`/api/v1/automation/follow-up-chains?dealIds=${deal.id}`).set(O());
    expect(ok.status).toBe(200);
    expect(ok.body.items).toEqual([
      expect.objectContaining({ dealId: deal.id, step: 1, status: 'ACTIVE' }),
    ]);
    expect(
      (await api().get('/api/v1/automation/follow-up-chains?dealIds=xyz').set(O())).status,
    ).toBe(400);
    expect((await api().get('/api/v1/automation/follow-up-chains').set(O())).status).toBe(400);
    expect((await api().get(`/api/v1/automation/follow-up-chains?dealIds=${deal.id}`)).status).toBe(
      401,
    );
  });
});
