import { randomUUID } from 'node:crypto';
import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { registerSmsService } from '../../lib/sms.js';
import {
  at,
  dispatch,
  fakeNow,
  firings,
  flushNow,
  installSms,
  jobOf,
  minutes,
  plus,
  runJob,
  runSweep,
  seedAutomation,
  setRule,
  settle,
  smsSent,
  startAutomationTestWorkers,
  tg,
  waitUntil,
} from '../../../test/automation.js';
import { createUser } from '../../../test/helpers.js';
import { setSettings } from '../../../test/staff.js';
import { clientWithDeal } from '../../../test/tasks.js';

/** 6.6.9 `form_signal` va 6.6.10 `form_sms` (6.15 «Forma, SMS, qo'ng'iroq»). */

const D = '2026-12-16';
const D1 = '2026-12-17';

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

function submit(
  c: { clientId: string; dealId: string | null },
  o: { submittedAt?: Date; type?: 'FORM' | 'MOBILE_APP'; submissionId?: string } = {},
) {
  const submissionId = o.submissionId ?? randomUUID();
  return dispatch('form.submitted', {
    submissionId,
    leadSourceId: randomUUID(),
    leadSourceName: 'Sayt',
    leadSourceType: o.type ?? 'FORM',
    kind: 'FORM',
    clientId: c.clientId,
    dealId: c.dealId,
    submittedAt: (o.submittedAt ?? new Date()).toISOString(),
    fields: [],
  }).then(() => submissionId);
}

const codes = (userId?: string) =>
  tg.filter((t) => !userId || t.userId === userId).map((t) => t.msg.code);

async function owned() {
  const owner = await createUser({ role: 'OPERATOR' });
  const c = await clientWithDeal({ ownerId: owner.id });
  await settle();
  return { owner, ...c };
}

describe('form_signal (6.6.9)', () => {
  beforeEach(async () => {
    await setRule('form_signal', { enabled: true, enabledAt: at(D, '08:00') });
  });

  it("kunduzgi ariza: vazifa (+5 daq), Telegram; 5 daqiqada urinish yo'q → eslatma; 15 daqiqada adminga", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const c = await owned();
    const now = fakeNow(at(D, '11:00'));
    const sid = await submit(c);

    const [f] = await firings('form_signal');
    expect(f).toMatchObject({ dedupeKey: sid, status: 'DONE', action: 'TASK' });
    expect(f!.data).toMatchObject({ night: false });
    const task = await prisma.task.findUniqueOrThrow({ where: { id: f!.taskId! } });
    expect(task.status).toBe('OPEN');
    expect(
      await prisma.task.count({ where: { clientId: c.clientId, autoKind: 'FORM_SIGNAL' } }),
    ).toBe(1);
    await waitUntil(() => codes(c.owner.id).includes('automation.form_signal'));
    // CRM ichidagi bildirishnoma bu qoidadan chiqmaydi (3-modul `FORM_SUBMITTED`).
    expect(await prisma.notification.count({ where: { type: 'FORM_SUBMITTED' } })).toBe(0);

    const j5 = await jobOf('form_signal', `${sid}.5m`);
    const j15 = await jobOf('form_signal', `${sid}.15m`);
    expect(j5!.dueAt.getTime()).toBe(plus(now, minutes(5)).getTime());
    expect(j15!.dueAt.getTime()).toBe(plus(now, minutes(15)).getTime());

    await runJob('form_signal', `${sid}.5m`, plus(now, minutes(5)));
    await waitUntil(() => codes(c.owner.id).includes('automation.form_signal_5min'));
    const f5 = (await firings('form_signal')).find((x) => x.dedupeKey === `${sid}.5m`)!;
    expect(f5.status).toBe('DONE');
    expect(f5.data).toMatchObject({ calledWithin5m: false });

    await runJob('form_signal', `${sid}.15m`, plus(now, minutes(15)));
    const f15 = (await firings('form_signal')).find((x) => x.dedupeKey === `${sid}.15m`)!;
    expect(f15.status).toBe('BUFFERED');
    expect(f15.recipientIds).toEqual([admin.id]);
    await flushNow('form_signal');
    await waitUntil(() => codes(admin.id).includes('automation.form_signal_admin_15'));
    expect((await prisma.ruleFiring.findUniqueOrThrow({ where: { id: f15.id } })).status).toBe(
      'DONE',
    );
    // Takror hodisa — yangi harakat yo'q.
    await submit(c, { submissionId: sid, submittedAt: now });
    expect(await firings('form_signal')).toHaveLength(3);
  });

  it("5 daqiqa ichida qo'ng'iroq qilingan → eslatma va admin xabari yo'q, calledWithin5m = true", async () => {
    await createUser({ role: 'ADMIN' });
    const c = await owned();
    const now = fakeNow(at(D, '11:00'));
    const sid = await submit(c);
    await prisma.automationClientState.update({
      where: { clientId: c.clientId },
      data: { lastCallAttemptAt: plus(now, minutes(2)) },
    });
    await runJob('form_signal', `${sid}.5m`, plus(now, minutes(5)));
    await runJob('form_signal', `${sid}.15m`, plus(now, minutes(15)));
    const all = await firings('form_signal');
    const f5 = all.find((x) => x.dedupeKey === `${sid}.5m`)!;
    expect(f5).toMatchObject({ status: 'SKIPPED', reason: 'CALLED_BACK' });
    expect(f5.data).toMatchObject({ calledWithin5m: true });
    expect(all.find((x) => x.dedupeKey === `${sid}.15m`)).toMatchObject({
      status: 'SKIPPED',
      reason: 'CALLED_BACK',
    });
    await waitUntil(() => codes(c.owner.id).includes('automation.form_signal'));
    expect(codes()).not.toContain('automation.form_signal_5min');
  });

  it("mas'ulsiz mijoz: Telegram smenadagi segment xodimlariga", async () => {
    const op = await createUser({ role: 'OPERATOR' });
    const c = await clientWithDeal({ ownerId: null });
    await settle();
    fakeNow(at(D, '11:00'));
    await submit(c);
    await waitUntil(() => codes(op.id).includes('automation.form_signal'));
  });

  it("kechki ariza: Telegram yo'q; ish boshida jamlanma; nightAdminAlertTime da urinish bo'lmasa adminga", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const c = await owned();
    fakeNow(at(D, '22:00'));
    const sid = await submit(c);
    const [f] = await firings('form_signal');
    expect(f!.status).toBe('DONE');
    expect(f!.data).toMatchObject({ night: true });
    const task = await prisma.task.findUniqueOrThrow({ where: { id: f!.taskId! } });
    expect(task.dueAt.getTime()).toBe(at(D1, '09:00').getTime());
    expect(await jobOf('form_signal', `${sid}.5m`)).toBeNull();

    // 08:55 — hali ish vaqti emas.
    fakeNow(at(D1, '08:55'));
    await runSweep('form_signal');
    expect(await firings('form_signal')).toHaveLength(1);

    fakeNow(at(D1, '09:05'));
    await runSweep('form_signal');
    await waitUntil(() => codes(c.owner.id).includes('automation.form_night_digest'));
    expect(tg.find((t) => t.msg.code === 'automation.form_night_digest')!.msg.params).toMatchObject(
      { count: 1 },
    );
    await runSweep('form_signal');
    expect(
      (await firings('form_signal')).filter((x) => x.dedupeKey === `night.${D1}`),
    ).toHaveLength(1);
    expect(codes(admin.id)).not.toContain('automation.form_night_admin');

    fakeNow(at(D1, '10:01'));
    await runSweep('form_signal');
    await waitUntil(() => codes(admin.id).includes('automation.form_night_admin'));
    expect(codes().filter((x) => x === 'automation.form_signal')).toHaveLength(0);
  });

  it("kechki ariza, 10:00 gacha qo'ng'iroq qilingan → adminga yo'q", async () => {
    await createUser({ role: 'ADMIN' });
    const c = await owned();
    fakeNow(at(D, '23:00'));
    await submit(c);
    await prisma.automationClientState.update({
      where: { clientId: c.clientId },
      data: { lastCallTalkAt: at(D1, '09:30') },
    });
    fakeNow(at(D1, '10:05'));
    await runSweep('form_signal');
    expect(
      (await firings('form_signal')).filter((x) => x.dedupeKey === `nightAdmin.${D1}`),
    ).toHaveLength(0);
  });

  it("optom, mobil ilova, telefonsiz, 30 daqiqadan eski, 24 soatda ikkinchisi, yoqilishidan oldingi — o'tkaziladi", async () => {
    const now = fakeNow(at(D, '11:00'));
    await createUser({ role: 'OPERATOR' });
    const wh = await clientWithDeal({ segment: 'WHOLESALE' });
    const app = await clientWithDeal();
    const noPhone = await clientWithDeal();
    await prisma.clientPhone.deleteMany({ where: { clientId: noPhone.clientId } });
    const stale = await clientWithDeal();
    const twice = await clientWithDeal();
    const early = await clientWithDeal();
    await settle();

    await submit(wh);
    await submit(app, { type: 'MOBILE_APP' });
    await submit(noPhone);
    await submit(stale, { submittedAt: plus(now, -minutes(31)) });
    await submit(twice);
    await submit(twice);
    await submit(early, { submittedAt: at(D, '07:59') });

    const byClient = async (clientId: string) =>
      (await firings('form_signal'))
        .filter((f) => f.clientId === clientId)
        .map((f) => f.reason ?? '-')
        .sort();
    expect(await byClient(wh.clientId)).toEqual(['WHOLESALE']);
    expect(await byClient(app.clientId)).toEqual(['MOBILE_APP']);
    expect(await byClient(noPhone.clientId)).toEqual(['NO_PHONE']);
    expect(await byClient(stale.clientId)).toEqual(['STALE_SUBMISSION']);
    expect(await byClient(twice.clientId)).toEqual(['-', 'COOLDOWN']);
    expect(await byClient(early.clientId)).toEqual(['BEFORE_ENABLED']);
  });

  it('ikki ariza parallel (bir mijoz) → bitta signal, ikkinchisi COOLDOWN', async () => {
    const c = await owned();
    fakeNow(at(D, '11:00'));
    await Promise.all([submit(c), submit(c)]);
    const f = await firings('form_signal');
    expect(f.map((x) => x.status).sort()).toEqual(['DONE', 'SKIPPED']);
    expect(f.find((x) => x.status === 'SKIPPED')!.reason).toBe('COOLDOWN');
    expect(
      await prisma.task.count({ where: { clientId: c.clientId, autoKind: 'FORM_SIGNAL' } }),
    ).toBe(1);
  });
});

describe('form_sms (6.6.10)', () => {
  beforeEach(async () => {
    await setRule('form_sms', { enabled: true, enabledAt: at(D, '08:00') });
    await setSettings({
      'sms.templates': {
        formDay: 'Kunduzgi forma SMS',
        formNight: 'Kechki forma SMS',
        tgNotFound: '',
        orderDelivered: '',
        padReminder: '{vehicle} eslatma',
      },
    });
  });

  it('kunduzgi ariza → formDay; bir murojaatga bitta (takror ariza ALREADY_DONE)', async () => {
    installSms();
    const c = await clientWithDeal();
    await settle();
    fakeNow(at(D, '11:00'));
    await submit(c);
    await submit(c);
    expect(smsSent).toEqual([
      expect.objectContaining({ kind: 'FORM_LEAD', refId: c.dealId, text: 'Kunduzgi forma SMS' }),
    ]);
    const f = await firings('form_sms');
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ dedupeKey: `deal.${c.dealId}`, status: 'DONE', action: 'SMS' });
  });

  it('provayder rad etgan SMS (message.failed) hodisa qayta kelsa takror yuborilmaydi (tekshiruv)', async () => {
    const smsMessageId = randomUUID();
    installSms({ result: () => ({ status: 'QUEUED', messageId: smsMessageId }) });
    const c = await clientWithDeal();
    await settle();
    fakeNow(at(D, '11:00'));
    const submissionId = await submit(c);
    expect(smsSent).toHaveLength(1);
    await dispatch('message.failed', {
      messageId: smsMessageId,
      clientId: c.clientId,
      userId: null,
      authorType: 'AUTO',
      channel: 'SMS',
      accountId: null,
      reason: 'PROVIDER_ERROR',
      purpose: 'FORM_SMS',
    });
    expect((await firings('form_sms'))[0]).toMatchObject({
      status: 'FAILED',
      reason: 'PROVIDER_REJECTED',
    });
    // Domen hodisasi qayta uriniladi (boshqa tinglovchi xato bergan) — o'sha ariza yana keladi.
    await submit(c, { submissionId });
    expect(smsSent).toHaveLength(1);
    expect((await firings('form_sms'))[0]).toMatchObject({ status: 'FAILED' });
  });

  it('kechki ariza (20:00–09:00) → formNight', async () => {
    installSms();
    const c = await clientWithDeal();
    await settle();
    fakeNow(at(D, '21:30'));
    await submit(c);
    expect(smsSent.map((s) => s.text)).toEqual(['Kechki forma SMS']);
  });

  it('DAILY_LIMIT (151-SMS) → SKIPPED va chatga ichki izohni 6-modul yozadi; PHONE_24H → PHONE_COOLDOWN', async () => {
    installSms({ result: () => ({ status: 'SKIPPED', reason: 'DAILY_LIMIT' }) });
    const c = await clientWithDeal();
    const c2 = await clientWithDeal();
    await settle();
    fakeNow(at(D, '11:00'));
    await submit(c);
    expect((await firings('form_sms'))[0]).toMatchObject({
      status: 'SKIPPED',
      reason: 'DAILY_LIMIT',
    });
    const note = await prisma.message.findMany({
      where: { clientId: c.clientId, type: 'EVENT', direction: 'INTERNAL' },
    });
    expect(note.map((m) => (m.payload as { code?: string }).code)).toContain(
      'automation.form_sms_limit',
    );

    installSms({ result: () => ({ status: 'SKIPPED', reason: 'PHONE_24H' }) });
    await submit(c2);
    const f2 = (await firings('form_sms')).find((f) => f.clientId === c2.clientId)!;
    expect(f2).toMatchObject({ status: 'SKIPPED', reason: 'PHONE_COOLDOWN' });
    expect(smsSent).toHaveLength(0);
  });

  it("SMS ulanmagan, noto'g'ri raqam, optom, mobil ilova, eski ariza, bo'sh shablon — o'tkaziladi", async () => {
    registerSmsService(null);
    const now = fakeNow(at(D, '11:00'));
    const off = await clientWithDeal();
    const ru = await clientWithDeal();
    await prisma.clientPhone.updateMany({
      where: { clientId: ru.clientId },
      data: { e164: '+79161234567', raw: '+79161234567', key: '161234567' },
    });
    const wh = await clientWithDeal({ segment: 'WHOLESALE' });
    const app = await clientWithDeal();
    const old = await clientWithDeal();
    const empty = await clientWithDeal();
    await settle();
    await submit(off);
    installSms();
    await submit(ru);
    await submit(wh);
    await submit(app, { type: 'MOBILE_APP' });
    await submit(old, { submittedAt: plus(now, -minutes(31)) });
    await setSettings({
      'sms.templates': {
        formDay: '',
        formNight: '',
        tgNotFound: '',
        orderDelivered: '',
        padReminder: '{vehicle}',
      },
    });
    await submit(empty);
    const reason = async (clientId: string) =>
      (await firings('form_sms')).find((f) => f.clientId === clientId)?.reason;
    expect(await reason(off.clientId)).toBe('SMS_NOT_CONNECTED');
    expect(await reason(ru.clientId)).toBe('INVALID_PHONE');
    expect(await reason(wh.clientId)).toBe('WHOLESALE');
    expect(await reason(app.clientId)).toBe('MOBILE_APP');
    expect(await reason(old.clientId)).toBe('STALE_SUBMISSION');
    expect(await reason(empty.clientId)).toBe('NO_TEMPLATE');
    expect(smsSent).toHaveLength(0);
  });

  it('ikki hodisa parallel (bir murojaat) → bitta SMS', async () => {
    installSms();
    const c = await clientWithDeal();
    await settle();
    fakeNow(at(D, '11:00'));
    await Promise.all([submit(c), submit(c), submit(c)]);
    expect(smsSent).toHaveLength(1);
    expect(await firings('form_sms')).toHaveLength(1);
  });
});
