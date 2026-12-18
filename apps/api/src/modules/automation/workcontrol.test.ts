import { randomUUID } from 'node:crypto';
import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { closeAutoTask } from '../tasks/auto.service.js';
import { accounts } from '../../../test/conv.js';
import { clientWithDeal, manualTask, staff } from '../../../test/tasks.js';
import {
  at,
  dispatch,
  fakeNow,
  firings,
  flushNow,
  jobOf,
  jobsOf,
  minutes,
  plus,
  ruleDef,
  runJob,
  runSweep,
  seedAutomation,
  settle,
  startAutomationTestWorkers,
  tg,
} from '../../../test/automation.js';
import { processRuleJob } from './engine/runner.js';
import { buildOverdueMessage } from './rules/overdue_task_alert.rule.js';
import { overdueDedupeKey } from './rules/_overdue.js';

/** 6.6.5–6.6.8, 6.6.11, 6.6.12: ish nazorati qoidalari (6.15 «Javob kutayotgan mijoz»). */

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

const DAY = '2026-12-14'; // dushanba
const T10 = at(DAY, '10:00');

const MY_RULES = [
  'awaiting_reply_task',
  'awaiting_reply_owner_alert',
  'awaiting_reply_digest',
  'overdue_task_alert',
  'missed_call',
  'phone_given',
];

/** Mijoz (mas'ul bilan yoki mas'ulsiz) — boshlang'ich hodisalar o'tgandan keyin «toza» holat. */
async function client(o: { ownerId?: string | null; segment?: 'RETAIL' | 'WHOLESALE' } = {}) {
  const c = await clientWithDeal({
    ...(o.ownerId !== undefined ? { ownerId: o.ownerId } : {}),
    ...(o.segment ? { segment: o.segment } : {}),
  });
  await settle();
  await prisma.automationClientState.upsert({
    where: { clientId: c.clientId },
    create: { clientId: c.clientId, segment: o.segment ?? 'RETAIL' },
    update: { awaitingSince: null, awaitingMessageId: null },
  });
  return c;
}

async function clearJobs() {
  for (const k of MY_RULES)
    for (const j of await jobsOf(k)) await j.remove().catch(() => undefined);
}

/** Kiruvchi xabar hodisasi (6-modul tarqatuvchisiga to'g'ridan-to'g'ri). */
async function msgIn(clientId: string, when: Date, segment: 'RETAIL' | 'WHOLESALE' = 'RETAIL') {
  const messageId = randomUUID();
  await dispatch('message.received', {
    messageId,
    clientId,
    dealId: null,
    segment,
    channel: 'TELEGRAM',
    accountId: accounts[segment],
    identityId: null,
    type: 'TEXT',
    kind: 'MESSAGE',
    textPreview: 'Kolodka bormi?',
    occurredAt: when.toISOString(),
    ownerIdAtReceive: null,
    isNewClient: false,
    isNewDeal: false,
  });
  return messageId;
}

const replied = (clientId: string, when: Date) =>
  dispatch('conversation.replied', {
    clientId,
    dealId: null,
    userId: null,
    via: 'MESSAGE',
    at: when.toISOString(),
  });

const talked = (clientId: string, when: Date) =>
  dispatch('call.completed', {
    callId: randomUUID(),
    clientId,
    segment: 'RETAIL',
    userId: null,
    direction: 'OUT',
    result: 'ANSWERED',
    talkSec: 60,
    startedAt: plus(when, -60_000).toISOString(),
    endedAt: when.toISOString(),
  });

const openTasks = (clientId: string) =>
  prisma.task.findMany({ where: { clientId, status: 'OPEN' }, orderBy: { id: 'asc' } });

describe('awaiting_reply_task (6.6.5)', () => {
  it("15 daqiqa javob yo'q → bitta vazifa, NO_REPLY, overdue job; epizodga bitta job", async () => {
    const { user } = await staff();
    fakeNow(T10);
    const c = await client({ ownerId: user.id });
    await clearJobs();
    const m1 = await msgIn(c.clientId, T10);
    await msgIn(c.clientId, plus(T10, minutes(5)));
    const jobs = await jobsOf('awaiting_reply_task');
    expect(jobs).toHaveLength(1);
    const j = await jobOf('awaiting_reply_task', `${c.clientId}.${m1}`);
    expect(j!.dueAt.toISOString()).toBe(plus(T10, minutes(15)).toISOString());

    await runJob('awaiting_reply_task', `${c.clientId}.${m1}`, plus(T10, minutes(15)));
    const tasks = await openTasks(c.clientId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.autoKind).toBe('AWAITING_REPLY');
    expect(tasks[0]!.ownerId).toBe(user.id);
    expect(tasks[0]!.dueAt.toISOString()).toBe(plus(T10, minutes(15)).toISOString());
    expect(tasks[0]!.createdByType).toBe('AI');
    const n = await prisma.notification.findMany({ where: { type: 'NO_REPLY', userId: user.id } });
    expect(n).toHaveLength(1);
    expect(n[0]!.taskId).toBe(tasks[0]!.id);
    const f = await firings('awaiting_reply_task');
    expect(f.map((x) => [x.status, x.taskId])).toEqual([['DONE', tasks[0]!.id]]);
    const od = await jobOf('overdue_task_alert', overdueDedupeKey(tasks[0]!.id, tasks[0]!.dueAt));
    expect(od!.dueAt.toISOString()).toBe(plus(tasks[0]!.dueAt, minutes(15)).toISOString());
  });

  it("xodim javob bersa → SKIPPED REPLIED, vazifa yo'q", async () => {
    const { user } = await staff();
    fakeNow(T10);
    const c = await client({ ownerId: user.id });
    const m = await msgIn(c.clientId, T10);
    await replied(c.clientId, plus(T10, minutes(3)));
    await runJob('awaiting_reply_task', `${c.clientId}.${m}`, plus(T10, minutes(15)));
    expect(await openTasks(c.clientId)).toHaveLength(0);
    const f = await firings('awaiting_reply_task');
    expect(f.map((x) => [x.status, x.reason])).toEqual([['SKIPPED', 'REPLIED']]);
  });

  it("ochiq vazifa bor → HAS_OPEN_TASK; mas'ulsiz → NO_OWNER", async () => {
    const { user, actor } = await staff();
    fakeNow(T10);
    const a = await client({ ownerId: user.id });
    await manualTask(actor, a.clientId, 'FIND_PRODUCT', plus(T10, minutes(60)), {
      ownerId: user.id,
    });
    const ma = await msgIn(a.clientId, T10);
    const b = await client({ ownerId: null });
    const mb = await msgIn(b.clientId, T10);
    await runJob('awaiting_reply_task', `${a.clientId}.${ma}`, plus(T10, minutes(15)));
    await runJob('awaiting_reply_task', `${b.clientId}.${mb}`, plus(T10, minutes(15)));
    const f = await firings('awaiting_reply_task');
    expect(f.map((x) => [x.clientId, x.reason]).sort()).toEqual(
      [
        [a.clientId, 'HAS_OPEN_TASK'],
        [b.clientId, 'NO_OWNER'],
      ].sort(),
    );
    expect(await prisma.task.count({ where: { autoKind: 'AWAITING_REPLY' } })).toBe(0);
  });

  it("parallel ikki job va qo'lda yopilgandan keyin qayta → bitta firing, bitta vazifa", async () => {
    const { user } = await staff();
    fakeNow(T10);
    const c = await client({ ownerId: user.id });
    const m = await msgIn(c.clientId, T10);
    const j = await jobOf('awaiting_reply_task', `${c.clientId}.${m}`);
    fakeNow(plus(T10, minutes(15)));
    const def = ruleDef('awaiting_reply_task');
    await Promise.all([processRuleJob(def, j!.data), processRuleJob(def, j!.data)]);
    const tasks = await openTasks(c.clientId);
    expect(tasks).toHaveLength(1);
    expect((await closeAutoTask({ taskId: tasks[0]!.id }, 'REPLACED')).closed).toBe(1);
    await processRuleJob(def, j!.data);
    expect(
      await prisma.task.count({ where: { clientId: c.clientId, autoKind: 'AWAITING_REPLY' } }),
    ).toBe(1);
    expect(await firings('awaiting_reply_task')).toHaveLength(1);
  });

  it('kechasi yozgan → muddat 10:00; kechki avtojavob javob hisoblanmaydi', async () => {
    const { user } = await staff();
    const night = at(DAY, '21:00');
    fakeNow(night);
    const c = await client({ ownerId: user.id });
    const m = await msgIn(c.clientId, night);
    await dispatch('message.sent', {
      messageId: randomUUID(),
      clientId: c.clientId,
      dealId: null,
      segment: 'RETAIL',
      authorType: 'AUTO',
      channel: 'TELEGRAM',
      accountId: accounts.RETAIL,
      purpose: 'night_autoreply',
      at: plus(night, minutes(1)).toISOString(),
    });
    await runJob('awaiting_reply_task', `${c.clientId}.${m}`, plus(night, minutes(15)));
    const [t] = await openTasks(c.clientId);
    expect(t!.dueAt.toISOString()).toBe(at('2026-12-15', '10:00').toISOString());
  });

  it("limiter 15/2 daq; RECONCILE job qo'yadi, qo'lda ishga tushirish limitsiz darhol", async () => {
    expect(await ruleDef('awaiting_reply_task').limiter!()).toEqual({
      max: 15,
      durationMs: 120_000,
    });
    const { user } = await staff();
    fakeNow(T10);
    const ids: string[] = [];
    for (let i = 0; i < 17; i++) {
      const c = await client({ ownerId: user.id });
      await msgIn(c.clientId, T10);
      ids.push(c.clientId);
    }
    await clearJobs();
    fakeNow(plus(T10, minutes(20)));
    await runSweep('awaiting_reply_task', 'RECONCILE');
    expect(await jobsOf('awaiting_reply_task')).toHaveLength(17);
    expect(await prisma.task.count({ where: { autoKind: 'AWAITING_REPLY' } })).toBe(0);
    await clearJobs();
    const r = await runSweep('awaiting_reply_task', 'MANUAL');
    expect(r).toBeTruthy();
    expect(await prisma.task.count({ where: { autoKind: 'AWAITING_REPLY' } })).toBe(17);
    // Ikkinchi marta — hech narsa (dedupe).
    await runSweep('awaiting_reply_task', 'MANUAL');
    expect(await firings('awaiting_reply_task')).toHaveLength(17);
  });
});

describe('awaiting_reply_owner_alert (6.6.6)', () => {
  it("15 daqiqada mas'ulga Telegram; shu kuni ikkinchi kutishga takror yo'q", async () => {
    const { user } = await staff();
    fakeNow(T10);
    const c = await client({ ownerId: user.id });
    const m1 = await msgIn(c.clientId, T10);
    await runJob('awaiting_reply_owner_alert', `${c.clientId}.${m1}`, plus(T10, minutes(15)));
    expect(tg).toHaveLength(1);
    expect(tg[0]!.userId).toBe(user.id);
    expect(tg[0]!.msg.code).toBe('automation.awaiting_reply_owner');
    expect(tg[0]!.msg.params).toMatchObject({
      clientId: c.clientId,
      minutes: 15,
      channel: 'TELEGRAM',
    });

    await replied(c.clientId, plus(T10, minutes(20)));
    const t2 = at(DAY, '12:00');
    const m2 = await msgIn(c.clientId, t2);
    await runJob('awaiting_reply_owner_alert', `${c.clientId}.${m2}`, plus(t2, minutes(15)));
    expect(tg).toHaveLength(1);
    expect(await firings('awaiting_reply_owner_alert')).toHaveLength(1);
  });

  it('ish vaqti tugagan → ish boshlanishiga suriladi; 24 soatdan eski → yuborilmaydi', async () => {
    const { user } = await staff();
    const late = at(DAY, '19:50');
    fakeNow(late);
    const c = await client({ ownerId: user.id });
    const m = await msgIn(c.clientId, late);
    const out = await runJob(
      'awaiting_reply_owner_alert',
      `${c.clientId}.${m}`,
      plus(late, minutes(15)),
    );
    expect(out).toEqual({ rescheduleAt: at('2026-12-15', '09:00') });
    expect(tg).toHaveLength(0);
    await runJob('awaiting_reply_owner_alert', `${c.clientId}.${m}`, at('2026-12-16', '09:00'));
    expect(tg).toHaveLength(0);
    expect(await firings('awaiting_reply_owner_alert')).toHaveLength(0);
  });
});

describe('awaiting_reply_digest (6.6.7)', () => {
  it("12 mijoz → bitta xabar: 10 qator + «yana 2 ta»; ikkinchi o'tishda takror yo'q", async () => {
    const { user } = await staff();
    fakeNow(T10);
    const fresh = await client({ ownerId: user.id });
    for (let i = 0; i < 12; i++) {
      const c = await client({ ownerId: user.id });
      await msgIn(c.clientId, plus(T10, -minutes(40 + i)));
    }
    await msgIn(fresh.clientId, plus(T10, -minutes(10))); // hali 30 daqiqa emas
    tg.length = 0;
    await runSweep('awaiting_reply_digest');
    const mine = tg.filter((x) => x.msg.code === 'automation.awaiting_reply_digest');
    expect(mine).toHaveLength(1);
    expect(mine[0]!.userId).toBe(user.id);
    const p = mine[0]!.msg.params as { items: Array<{ waitingMinutes: number }>; more: number };
    expect(p.items).toHaveLength(10);
    expect(p.more).toBe(2);
    expect(p.items[0]!.waitingMinutes).toBe(51); // eng uzoq kutgan birinchi
    expect(await firings('awaiting_reply_digest')).toHaveLength(12);
    tg.length = 0;
    await runSweep('awaiting_reply_digest');
    expect(tg).toHaveLength(0);
  });

  it("mas'ulsiz optom → adminlardan 2 tasi; ish vaqtidan tashqari — hech narsa", async () => {
    await staff('ADMIN');
    await staff('ADMIN');
    await staff('ADMIN');
    fakeNow(T10);
    const c = await client({ ownerId: null, segment: 'WHOLESALE' });
    await msgIn(c.clientId, plus(T10, -minutes(45)), 'WHOLESALE');
    tg.length = 0;
    fakeNow(at(DAY, '21:00'));
    await runSweep('awaiting_reply_digest');
    expect(tg).toHaveLength(0);
    fakeNow(T10);
    await runSweep('awaiting_reply_digest');
    expect(tg.filter((x) => x.msg.code === 'automation.awaiting_reply_digest')).toHaveLength(2);
    const [f] = await firings('awaiting_reply_digest');
    expect(f!.recipientIds).toHaveLength(2);
  });
});

describe('overdue_task_alert (6.6.8)', () => {
  it("muddatdan 15 daqiqa o'tib ochiq → bufer, flush adminga bitta xabar", async () => {
    const { user } = await staff('OPERATOR', { name: 'Ali' });
    const { user: admin } = await staff('ADMIN');
    fakeNow(T10);
    const c = await client({ ownerId: user.id });
    const m = await msgIn(c.clientId, T10);
    await runJob('awaiting_reply_task', `${c.clientId}.${m}`, plus(T10, minutes(15)));
    const [t] = await openTasks(c.clientId);
    const key = overdueDedupeKey(t!.id, t!.dueAt);
    await runJob('overdue_task_alert', key, plus(t!.dueAt, minutes(15)));
    const f = await firings('overdue_task_alert');
    expect(f.map((x) => x.status)).toEqual(['BUFFERED']);
    expect(f[0]!.recipientIds).toContain(admin.id);
    tg.length = 0;
    await flushNow('overdue_task_alert');
    const msg = tg.find((x) => x.userId === admin.id)!.msg;
    expect(msg.code).toBe('automation.overdue_tasks_admin');
    const emp = (msg.params as { employees: Array<{ ownerName: string; items: unknown[] }> })
      .employees;
    expect(emp).toHaveLength(1);
    expect(emp[0]!.ownerName).toBe('Ali');
    expect((await firings('overdue_task_alert'))[0]!.status).toBe('DONE');
  });

  it("vazifa yopilgan → TASK_CLOSED; muddat o'zgarsa yangi job, eskisi jim", async () => {
    const { user } = await staff();
    await staff('ADMIN');
    fakeNow(T10);
    const c = await client({ ownerId: user.id });
    const m = await msgIn(c.clientId, T10);
    await runJob('awaiting_reply_task', `${c.clientId}.${m}`, plus(T10, minutes(15)));
    const [t] = await openTasks(c.clientId);
    const oldKey = overdueDedupeKey(t!.id, t!.dueAt);
    const newDue = plus(t!.dueAt, minutes(60));
    await prisma.task.update({ where: { id: t!.id }, data: { dueAt: newDue } });
    await dispatch('task.updated', {
      taskId: t!.id,
      clientId: c.clientId,
      changes: { dueAt: newDue.toISOString() },
      byUser: true,
    });
    const newKey = overdueDedupeKey(t!.id, newDue);
    expect(await jobOf('overdue_task_alert', newKey)).not.toBeNull();
    await runJob('overdue_task_alert', oldKey, plus(t!.dueAt, minutes(15)));
    expect(await firings('overdue_task_alert')).toHaveLength(0);
    await prisma.task.update({ where: { id: t!.id }, data: { status: 'DONE' } });
    await runJob('overdue_task_alert', newKey, plus(newDue, minutes(15)));
    const f = await firings('overdue_task_alert');
    expect(f.map((x) => [x.status, x.reason])).toEqual([['SKIPPED', 'TASK_CLOSED']]);
  });

  it("jamlanma: xodim bo'yicha guruh, har xodimdan perEmployeeMax (8) tagacha", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({
      firingId: String(i),
      clientId: `c${i}`,
      dealId: null,
      taskId: `t${i}`,
      data: {
        ownerId: 'u1',
        ownerName: 'Ali',
        clientId: `c${i}`,
        clientName: `Mijoz ${i}`,
        titleCode: 'task.auto.awaiting_reply',
        dueAt: new Date(Date.UTC(2026, 11, 14, 5, i)).toISOString(),
      },
    }));
    const msg = buildOverdueMessage(items, 8);
    expect(msg.params.employees[0]!.items).toHaveLength(8);
    expect(msg.params.employees[0]!.more).toBe(2);
  });
});

describe('missed_call (6.6.11)', () => {
  const missed = (
    clientId: string,
    callId: string,
    when: Date,
    o: { segment?: 'RETAIL' | 'WHOLESALE'; line?: string | null } = {},
  ) =>
    dispatch('call.missed', {
      callId,
      clientId,
      segment: o.segment ?? 'RETAIL',
      phone: '+998901112233',
      line: o.line ?? null,
      at: when.toISOString(),
    });

  it("vazifa CALL_MISSED (faqat qo'ng'iroq, jarimali) va Telegram; takror hodisa — bitta", async () => {
    const { user } = await staff();
    fakeNow(T10);
    const c = await client({ ownerId: user.id });
    const callId = randomUUID();
    await missed(c.clientId, callId, T10);
    await missed(c.clientId, callId, T10);
    const tasks = await openTasks(c.clientId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      autoKind: 'CALL_MISSED',
      closeOnlyByCall: true,
      penaltyEligible: true,
      ownerId: user.id,
    });
    expect(tg.filter((x) => x.msg.code === 'automation.missed_call').map((x) => x.userId)).toEqual([
      user.id,
    ]);
    expect(await firings('missed_call')).toHaveLength(1);

    // Ikkinchi qo'ng'iroq: Telegram alohida, vazifa bitta.
    await missed(c.clientId, randomUUID(), plus(T10, minutes(5)));
    expect(await openTasks(c.clientId)).toHaveLength(1);
    expect(tg.filter((x) => x.msg.code === 'automation.missed_call')).toHaveLength(2);
  });

  it('qayta gaplashilgan → CALLED_BACK; boshqa segment liniyasi → OTHER_SEGMENT_LINE', async () => {
    const { user } = await staff();
    fakeNow(T10);
    const c = await client({ ownerId: user.id });
    await talked(c.clientId, plus(T10, minutes(2)));
    await missed(c.clientId, 'call-1', T10);
    await missed(c.clientId, 'call-2', plus(T10, minutes(5)), { line: 'WHOLESALE' });
    const f = await firings('missed_call');
    expect(f.map((x) => [x.dedupeKey, x.reason]).sort()).toEqual([
      ['call-1', 'CALLED_BACK'],
      ['call-2', 'OTHER_SEGMENT_LINE'],
    ]);
    expect(await openTasks(c.clientId)).toHaveLength(0);
    expect(tg).toHaveLength(0);
  });

  it('keyin gaplashilsa vazifa yopiladi (3-modul)', async () => {
    const { user } = await staff();
    const c = await client({ ownerId: user.id });
    const now = new Date();
    await missed(c.clientId, 'cb-1', plus(now, -minutes(5)));
    expect(await openTasks(c.clientId)).toHaveLength(1);
    const end = plus(new Date(), 1000);
    await domainEvents.emit('call.completed', {
      callId: randomUUID(),
      clientId: c.clientId,
      segment: 'RETAIL',
      userId: user.id,
      direction: 'OUT',
      result: 'ANSWERED',
      talkSec: 40,
      startedAt: plus(end, -60_000).toISOString(),
      endedAt: end.toISOString(),
    });
    await settle();
    expect(await openTasks(c.clientId)).toHaveLength(0);
  });

  it("mas'ulsiz optom → adminlar (ko'pi bilan maxRecipients)", async () => {
    for (let i = 0; i < 4; i++) await staff('ADMIN');
    fakeNow(T10);
    const c = await client({ ownerId: null, segment: 'WHOLESALE' });
    await missed(c.clientId, 'w-1', T10, { segment: 'WHOLESALE' });
    const sent = tg.filter((x) => x.msg.code === 'automation.missed_call');
    expect(sent).toHaveLength(3);
    expect(await openTasks(c.clientId)).toHaveLength(1);
  });
});

describe('phone_given (6.6.12)', () => {
  const added = (clientId: string, e164: string, source: 'AI_EXTRACT' | 'USER' = 'AI_EXTRACT') =>
    dispatch('client.phone_added', { clientId, e164, source });

  it("AI ajratgan raqam → 15 daqiqalik qo'ng'iroq vazifasi va Telegram; USER manbasi — yo'q", async () => {
    const { user } = await staff();
    fakeNow(T10);
    const c = await client({ ownerId: user.id });
    await added(c.clientId, '+998901234567', 'USER');
    expect(await firings('phone_given')).toHaveLength(0);
    await added(c.clientId, '+998901234567');
    await added(c.clientId, '+998901234567');
    const tasks = await openTasks(c.clientId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ autoKind: 'PHONE_GIVEN', closeOnlyByCall: true });
    expect(tasks[0]!.dueAt.toISOString()).toBe(plus(T10, minutes(15)).toISOString());
    expect(tg.filter((x) => x.msg.code === 'automation.phone_given').map((x) => x.userId)).toEqual([
      user.id,
    ]);
    expect(await firings('phone_given')).toHaveLength(1);
  });

  it('7 kun ichida gaplashilgan → CALLED_BACK; kechasi — ertasi 10:00, Telegramsiz', async () => {
    const { user } = await staff();
    fakeNow(T10);
    const a = await client({ ownerId: user.id });
    await talked(a.clientId, plus(T10, -minutes(60 * 24 * 3)));
    await added(a.clientId, '+998901234568');
    const night = at(DAY, '22:00');
    fakeNow(night);
    const b = await client({ ownerId: user.id });
    await added(b.clientId, '+998901234569');
    const f = await firings('phone_given');
    expect(
      [...f].sort((x, y) => +x.firedAt - +y.firedAt).map((x) => [x.clientId, x.status, x.reason]),
    ).toEqual([
      [a.clientId, 'SKIPPED', 'CALLED_BACK'],
      [b.clientId, 'DONE', null],
    ]);
    const [t] = await openTasks(b.clientId);
    expect(t!.dueAt.toISOString()).toBe(at('2026-12-15', '10:00').toISOString());
    expect(tg.filter((x) => x.msg.code === 'automation.phone_given')).toHaveLength(0);
  });
});
