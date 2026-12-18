import { randomUUID } from 'node:crypto';
import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { registerSmsService } from '../../lib/sms.js';
import { addDays } from '../../lib/time.js';
import { upsertAutoTask } from '../tasks/auto.service.js';
import { processRuleJob } from './engine/runner.js';
import { reminderDedupeKey } from './rules/reminder_sms.rule.js';
import { clientWithDeal } from '../../../test/tasks.js';
import {
  at,
  dispatch,
  fakeNow,
  firings,
  installSms,
  jobOf,
  jobsOf,
  ruleDef,
  runJob,
  runSweep,
  seedAutomation,
  setRule,
  settle,
  smsSent,
  startAutomationTestWorkers,
} from '../../../test/automation.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { setSettings } from '../../../test/staff.js';
import { postOrder, product, seedSales } from '../../../test/sales.js';

/** 6.6.16 `reminder_sms` va `GET|POST /automation/reminder-sms/:taskId` (6.15 «Eslatma SMS»). */

const D = '2027-01-12';
const day = (n: number, time: string) => at(addDays(D, n), time);
const KEY = 'reminder_sms';
const PADS = randomUUID();
const OTHER = randomUUID();

let workers: Worker[] = [];
beforeAll(() => {
  workers = startAutomationTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedAutomation();
  await setRule(KEY, { enabled: true, enabledAt: at('2026-01-01', '00:00') });
  await setSettings({
    'automation.reminderSms': {
      window: { start: '10:00', end: '19:00' },
      batch: { max: 30, perMinutes: 10 },
      categoryIds: [PADS],
    },
    'sms.templates': {
      formDay: '',
      formNight: '',
      tgNotFound: '',
      orderDelivered: '',
      padReminder: '{client}: {vehicle} uchun tormoz kolodkasini almashtirish vaqti keldi',
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
});

async function reminder(
  o: { ownerId: string; categoryIds?: string[]; dueAt?: Date; kind?: string } = { ownerId: '' },
) {
  const c = await clientWithDeal({ ownerId: o.ownerId, name: 'Ali' });
  await settle();
  const vm = await prisma.vehicleModel.create({
    data: {
      make: 'Chevrolet',
      model: 'Cobalt',
      name: 'Chevrolet Cobalt',
      key: `cobalt-${randomUUID()}`,
    },
  });
  const r = await upsertAutoTask({
    clientId: c.clientId,
    kind: o.kind ?? 'PURCHASE_REMINDER',
    ownerId: o.ownerId,
    dueAt: o.dueAt ?? day(0, '11:00'),
    line: { code: 'task.auto.purchase_reminder' },
    actorType: 'SYSTEM',
    meta: { orderId: randomUUID(), categoryIds: o.categoryIds ?? [PADS], vehicleModelId: vm.id },
  });
  const t = r.task!;
  await prisma.task.update({ where: { id: t.id }, data: { createdAt: day(-30, '10:00') } });
  return { ...c, task: { ...t, createdAt: day(-30, '10:00') } };
}

function due(x: Awaited<ReturnType<typeof reminder>>) {
  return dispatch('task.due', {
    taskId: x.task.id,
    clientId: x.clientId,
    ownerId: x.task.ownerId,
    autoKind: x.task.autoKind,
    dueAt: x.task.dueAt.toISOString(),
    createdAt: x.task.createdAt.toISOString(),
    meta: x.task.meta as Record<string, unknown>,
  });
}

const URL = (taskId: string) => `/api/v1/automation/reminder-sms/${taskId}`;

describe('reminder_sms (6.6.16)', () => {
  it("task.due (kesishgan tovar turi) → bitta SMS, matn o'zgaruvchilari bilan; vazifa yopilmaydi", async () => {
    installSms();
    const op = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: op.userId });
    fakeNow(day(0, '11:00'));
    await due(x);
    const k = reminderDedupeKey(x.task.id);
    expect(await jobOf(KEY, k)).not.toBeNull();
    await runJob(KEY, k);
    expect(smsSent).toEqual([
      expect.objectContaining({
        kind: 'PAD_REMINDER',
        refId: x.task.id,
        text: 'Ali: Chevrolet Cobalt uchun tormoz kolodkasini almashtirish vaqti keldi',
      }),
    ]);
    expect((await prisma.task.findUniqueOrThrow({ where: { id: x.task.id } })).status).toBe('OPEN');
    vi.useRealTimers(); // JWT haqiqiy soat bilan tekshiriladi
    const st = await api().get(URL(x.task.id)).set(bearer(op.accessToken));
    expect(st.status).toBe(200);
    expect(st.body).toMatchObject({ status: 'SENT', sentAt: day(0, '11:00').toISOString() });
    // Takror hodisa — ikkinchi SMS yo'q.
    fakeNow(day(0, '11:30'));
    await due(x);
    await runJob(KEY, k).catch(() => null);
    expect(smsSent).toHaveLength(1);
  });

  it("tovar turi kesishmasa, PURCHASE_REMINDER bo'lmasa yoki yoqilishidan oldin yaratilgan bo'lsa → yuborilmaydi", async () => {
    installSms();
    const op = await createAndLogin('OPERATOR');
    const other = await reminder({ ownerId: op.userId, categoryIds: [OTHER] });
    const early = await reminder({ ownerId: op.userId });
    const before = at('2025-12-01', '10:00');
    await prisma.task.update({ where: { id: early.task.id }, data: { createdAt: before } });
    fakeNow(day(0, '11:00'));
    await due(other);
    await due({ ...early, task: { ...early.task, createdAt: before } });
    await dispatch('task.due', {
      taskId: randomUUID(),
      clientId: other.clientId,
      ownerId: op.userId,
      autoKind: 'AWAITING_REPLY',
      dueAt: day(0, '11:00').toISOString(),
      createdAt: day(0, '10:00').toISOString(),
      meta: {},
    });
    expect(await jobsOf(KEY)).toHaveLength(2);
    await runJob(KEY, reminderDedupeKey(other.task.id));
    await runJob(KEY, reminderDedupeKey(early.task.id));
    const r = Object.fromEntries((await firings(KEY)).map((f) => [f.taskId, f.reason]));
    expect(r[other.task.id]).toBe('NOT_APPLICABLE');
    expect(r[early.task.id]).toBe('BEFORE_ENABLED');
    expect(smsSent).toHaveLength(0);
  });

  it('08:00 da muddati kelgan → 10:00 da; pauzada → pauzadan keyingi ochilishda (kutadi)', async () => {
    installSms();
    const op = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: op.userId, dueAt: day(0, '08:00') });
    const p = await reminder({ ownerId: op.userId });
    await prisma.client.update({
      where: { id: p.clientId },
      data: { pausedUntil: day(1, '15:00') },
    });
    fakeNow(day(0, '08:00'));
    await due(x);
    await due(p);
    expect(await runJob(KEY, reminderDedupeKey(x.task.id))).toEqual({
      rescheduleAt: day(0, '10:00'),
    });
    expect(await runJob(KEY, reminderDedupeKey(p.task.id), day(0, '11:00'))).toEqual({
      rescheduleAt: day(1, '15:00'),
    });
    await runJob(KEY, reminderDedupeKey(x.task.id), day(0, '10:00'));
    expect(smsSent.map((s) => s.refId)).toEqual([x.task.id]);
    expect(await firings(KEY)).toHaveLength(1);
  });

  it("task.due yo'qolsa: RECONCILE (har 10 daq) listDueAutoTasks bilan topadi va bir marta", async () => {
    installSms();
    const op = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: op.userId, dueAt: day(0, '11:00') });
    fakeNow(day(0, '11:05'));
    await runSweep(KEY, 'RECONCILE');
    const k = reminderDedupeKey(x.task.id);
    expect(await jobOf(KEY, k)).not.toBeNull();
    await runJob(KEY, k);
    expect(smsSent).toHaveLength(1);
    fakeNow(day(0, '11:15'));
    await runSweep(KEY, 'RECONCILE');
    expect(await jobOf(KEY, k)).toBeNull();
    expect(smsSent).toHaveLength(1);
  });

  it("navbat tezligi 30 / 10 daq; 9-modul PER_TICK_LIMIT → job keyinroqqa suriladi, firing yo'q", async () => {
    expect(await ruleDef(KEY).limiter!()).toEqual({ max: 30, durationMs: 10 * 60_000 });
    installSms({ result: () => ({ status: 'SKIPPED', reason: 'PER_TICK_LIMIT' }) });
    const op = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: op.userId });
    fakeNow(day(0, '11:00'));
    await due(x);
    expect(await runJob(KEY, reminderDedupeKey(x.task.id))).toEqual({
      rescheduleAt: day(0, '11:10'),
    });
    expect(await firings(KEY)).toHaveLength(0);
  });

  it('ikki job parallel → bitta SMS', async () => {
    installSms();
    const op = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: op.userId });
    fakeNow(day(0, '11:00'));
    await due(x);
    const j = await jobOf(KEY, reminderDedupeKey(x.task.id));
    await Promise.all([
      processRuleJob(ruleDef(KEY), j!.data),
      processRuleJob(ruleDef(KEY), j!.data),
    ]);
    expect(smsSent).toHaveLength(1);
    expect(await firings(KEY)).toHaveLength(1);
  });
});

describe("reminder-sms API (6.6.16 «Qo'lda»)", () => {
  it("qo'lda (qoida o'chiq, oyna tashqarisi) → 201 SENT; ikkinchisi 409; keyin avtomatik ketmaydi", async () => {
    installSms();
    await setRule(KEY, { enabled: false });
    // Oyna hozir yopiq bo'lsin (qo'lda yuborishda tekshirilmaydi).
    await setSettings({
      'automation.reminderSms': {
        window: { start: '03:00', end: '03:01' },
        batch: { max: 30, perMinutes: 10 },
        categoryIds: [PADS],
      },
    });
    const op = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: op.userId });
    const none = await api().get(URL(x.task.id)).set(bearer(op.accessToken));
    expect(none.body).toEqual({ status: 'NONE' });
    const r = await api().post(URL(x.task.id)).set(bearer(op.accessToken));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'SENT' });
    expect(smsSent).toHaveLength(1);
    const again = await api().post(URL(x.task.id)).set(bearer(op.accessToken));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('REMINDER_SMS_ALREADY_SENT');

    await setRule(KEY, { enabled: true, enabledAt: at('2026-01-01', '00:00') });
    await setSettings({
      'automation.reminderSms': {
        window: { start: '10:00', end: '19:00' },
        batch: { max: 30, perMinutes: 10 },
        categoryIds: [PADS],
      },
    });
    fakeNow(day(1, '11:00'));
    await due(x);
    await runJob(KEY, reminderDedupeKey(x.task.id));
    expect(smsSent).toHaveLength(1);
  });

  it("avtomatik yuborilgan vazifaga qo'lda → 409 REMINDER_SMS_ALREADY_SENT", async () => {
    installSms();
    const op = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: op.userId });
    fakeNow(day(0, '11:00'));
    await due(x);
    await runJob(KEY, reminderDedupeKey(x.task.id));
    vi.useRealTimers();
    const r = await api().post(URL(x.task.id)).set(bearer(op.accessToken));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('REMINDER_SMS_ALREADY_SENT');
    expect(smsSent).toHaveLength(1);
  });

  it('ikki parallel POST → bitta 201, bitta 409, bitta SMS', async () => {
    installSms();
    const op = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: op.userId });
    const rs = await Promise.all([
      api().post(URL(x.task.id)).set(bearer(op.accessToken)),
      api().post(URL(x.task.id)).set(bearer(op.accessToken)),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(smsSent).toHaveLength(1);
  });

  it("409 REMINDER_SMS_NOT_ALLOWED: eslatma vazifasi emas, telefon yo'q, SMS ulanmagan, bloklangan", async () => {
    const op = await createAndLogin('OPERATOR');
    const notReminder = await reminder({ ownerId: op.userId, kind: 'AWAITING_REPLY' });
    const noPhone = await reminder({ ownerId: op.userId });
    await prisma.clientPhone.deleteMany({ where: { clientId: noPhone.clientId } });
    const blocked = await reminder({ ownerId: op.userId });
    await prisma.client.update({ where: { id: blocked.clientId }, data: { isBlocked: true } });
    const off = await reminder({ ownerId: op.userId });
    installSms();
    const reason = async (taskId: string) => {
      const r = await api().post(URL(taskId)).set(bearer(op.accessToken));
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe('REMINDER_SMS_NOT_ALLOWED');
      return r.body.error.details.reason as string;
    };
    expect(await reason(notReminder.task.id)).toBe('NOT_REMINDER_TASK');
    expect(await reason(noPhone.task.id)).toBe('NO_PHONE');
    expect(await reason(blocked.task.id)).toBe('CLIENT_BLOCKED');
    registerSmsService(null);
    expect(await reason(off.task.id)).toBe('SMS_NOT_CONNECTED');
    expect(smsSent).toHaveLength(0);
  });

  it("avtomatik rad (telefon yo'q) qo'lda yuborishni to'smaydi", async () => {
    installSms();
    const op = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: op.userId });
    const phones = await prisma.clientPhone.findMany({ where: { clientId: x.clientId } });
    await prisma.clientPhone.deleteMany({ where: { clientId: x.clientId } });
    fakeNow(day(0, '11:00'));
    await due(x);
    await runJob(KEY, reminderDedupeKey(x.task.id));
    expect((await firings(KEY))[0]).toMatchObject({ status: 'SKIPPED', reason: 'NO_PHONE' });
    await prisma.clientPhone.createMany({ data: phones });
    vi.useRealTimers();
    const r = await api().post(URL(x.task.id)).set(bearer(op.accessToken));
    expect(r.status).toBe(201);
    expect(smsSent).toHaveLength(1);
  });

  it("boshqa xodimning vazifasi → 404 TASK_NOT_FOUND; noto'g'ri id → 400", async () => {
    installSms();
    const owner = await createAndLogin('OPERATOR');
    const other = await createAndLogin('OPERATOR');
    const x = await reminder({ ownerId: owner.userId });
    for (const r of [
      await api().get(URL(x.task.id)).set(bearer(other.accessToken)),
      await api().post(URL(x.task.id)).set(bearer(other.accessToken)),
    ]) {
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe('TASK_NOT_FOUND');
    }
    const bad = await api().post(URL('abc')).set(bearer(owner.accessToken));
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(smsSent).toHaveLength(0);
  });
});

describe('order_delivered_sms (6.6.19)', () => {
  const OD = 'order_delivered_sms';
  beforeEach(async () => {
    await setRule(OD, { enabled: true, enabledAt: day(0, '09:00') });
    await setSettings({
      'sms.templates': {
        formDay: '',
        formNight: '',
        tgNotFound: '',
        orderDelivered: "{ism}, buyurtmangiz berildi: {summa} so'm",
        padReminder: '{vehicle}',
      },
    });
  });

  const delivered = (clientId: string, o: { createdAt?: Date; isTest?: boolean } = {}) => {
    const orderId = randomUUID();
    return dispatch('order.delivered', {
      orderId,
      clientId,
      segment: 'RETAIL',
      kind: 'STANDARD',
      sellerId: null,
      totalUzs: '450000',
      acceptedUzs: '450000',
      createdAt: (o.createdAt ?? day(0, '10:00')).toISOString(),
      deliveredAt: day(0, '11:00').toISOString(),
      isTest: o.isTest ?? false,
    }).then(() => orderId);
  };

  it("order.delivered → bitta SMS (order.{orderId}); takror va parallel hodisa — ikkinchisi yo'q", async () => {
    installSms();
    const c = await clientWithDeal({ name: 'Vali' });
    await settle();
    fakeNow(day(0, '11:00'));
    const orderId = await delivered(c.clientId);
    expect(smsSent).toEqual([
      expect.objectContaining({
        kind: 'ORDER_DELIVERED',
        refId: orderId,
        text: "Vali, buyurtmangiz berildi: 450 000 so'm",
      }),
    ]);
    expect((await firings(OD))[0]).toMatchObject({ dedupeKey: `order.${orderId}`, status: 'DONE' });
    // Takror hodisa — o'sha buyurtmaga ikkinchi SMS yo'q.
    await dispatch('order.delivered', {
      orderId,
      clientId: c.clientId,
      segment: 'RETAIL',
      kind: 'STANDARD',
      sellerId: null,
      totalUzs: '450000',
      acceptedUzs: '450000',
      createdAt: day(0, '10:00').toISOString(),
      deliveredAt: day(0, '11:00').toISOString(),
      isTest: false,
    });
    expect(smsSent.filter((x) => x.refId === orderId)).toHaveLength(1);
    // Yangi buyurtma, ikki hodisa parallel → bitta SMS.
    const payload = {
      orderId: randomUUID(),
      clientId: c.clientId,
      segment: 'RETAIL',
      kind: 'STANDARD',
      sellerId: null,
      totalUzs: '450000',
      acceptedUzs: '450000',
      createdAt: day(0, '10:00').toISOString(),
      deliveredAt: day(0, '11:00').toISOString(),
      isTest: false,
    } as const;
    await Promise.all([dispatch('order.delivered', payload), dispatch('order.delivered', payload)]);
    expect(smsSent.filter((x) => x.refId === payload.orderId)).toHaveLength(1);
  });

  it('haqiqiy Order: {buyurtma} — buyurtma raqami, {ism} va {summa} (tekshiruv)', async () => {
    installSms();
    await setRule(OD, { enabled: true, enabledAt: at('2026-01-01', '00:00') });
    await setSettings({
      'sms.templates': {
        formDay: '',
        formNight: '',
        tgNotFound: '',
        orderDelivered: '{ism}: №{buyurtma} berildi, {summa} so‘m',
        padReminder: '{vehicle}',
      },
    });
    await seedSales();
    const admin = await createAndLogin('ADMIN');
    const p = await product({ stock: '5', retailPrice: '150000' });
    const c = await clientWithDeal({ name: 'Vali' });
    await settle();
    const res = await postOrder(admin.accessToken, {
      clientId: c.clientId,
      items: [{ productId: p.id, quantity: '2' }],
    });
    expect(res.status).toBe(201);
    const o = await prisma.order.findUniqueOrThrow({
      where: { id: res.body.id },
      select: { number: true, createdAt: true, isTest: true },
    });
    await settle();
    // Hodisa (yetkazilgan bo'lsa o'zi kelgan) yana bir bor — dedupe bitta SMS qoldiradi.
    await dispatch('order.delivered', {
      orderId: res.body.id,
      clientId: c.clientId,
      segment: 'RETAIL',
      kind: 'STANDARD',
      sellerId: null,
      totalUzs: '300000',
      acceptedUzs: '300000',
      createdAt: o.createdAt.toISOString(),
      deliveredAt: new Date().toISOString(),
      isTest: o.isTest,
    });
    const mine = smsSent.filter((x) => x.refId === res.body.id);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.text).toBe(`Vali: №${o.number} berildi, 300 000 so‘m`);
  });

  it("isTest → hech narsa; yoqilishidan oldingi buyurtma, bloklangan, telefonsiz → o'tkaziladi", async () => {
    installSms();
    const a = await clientWithDeal();
    const b = await clientWithDeal();
    const blocked = await clientWithDeal();
    const noPhone = await clientWithDeal();
    await settle();
    await prisma.client.update({ where: { id: blocked.clientId }, data: { isBlocked: true } });
    await prisma.clientPhone.deleteMany({ where: { clientId: noPhone.clientId } });
    fakeNow(day(0, '11:00'));
    await delivered(a.clientId, { isTest: true });
    expect(await firings(OD)).toHaveLength(0);
    await delivered(b.clientId, { createdAt: day(0, '08:59') });
    await delivered(blocked.clientId);
    await delivered(noPhone.clientId);
    const r = Object.fromEntries((await firings(OD)).map((f) => [f.clientId, f.reason]));
    expect(r).toEqual({
      [b.clientId]: 'BEFORE_ENABLED',
      [blocked.clientId]: 'CLIENT_BLOCKED',
      [noPhone.clientId]: 'NO_PHONE',
    });
    expect(smsSent).toHaveLength(0);
  });
});
