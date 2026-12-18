import { randomUUID } from 'node:crypto';
import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Channel } from '@azauto/shared';
import { prisma, type Prisma } from '../../lib/prisma.js';
import { addDays } from '../../lib/time.js';
import { getAdapter, registerChannelAdapter } from '../conversations/channels.js';
import { testChannelAdapter } from '../conversations/testChannel.adapter.js';
import { changeDealStage } from '../deals/deals.service.js';
import { closeAutoTasksOnContact } from '../tasks/auto.service.js';
import { patchTask } from '../tasks/tasks.service.js';
import { processRuleJob } from './engine/runner.js';
import { listRules } from './engine/registry.js';
import { firstStepAt } from './rules/_chain.js';
import { stagesOf } from '../../../test/crm.js';
import { clientWithDeal, manualTask, staff } from '../../../test/tasks.js';
import {
  at,
  dispatch,
  fakeNow,
  firings,
  jobOf,
  plus,
  ruleDef,
  runJob,
  runSweep,
  seedAutomation,
  setRule,
  settle,
  startAutomationTestWorkers,
  TZ,
} from '../../../test/automation.js';

/**
 * 6.15 «15 daqiqa qoidasi va zanjir», «Eski lidlar (7+2)»: `silence_15min`, `follow_up_chain`,
 * `stale_lead_close`. Vaqt soxta (`fakeNow`), kompaniya zonasi Asia/Tashkent.
 */

const D = '2027-01-12';
const day = (n: number, time: string) => at(addDays(D, n), time);
const MINE = ['silence_15min', 'follow_up_chain', 'stale_lead_close'];

let workers: Worker[] = [];
beforeAll(() => {
  workers = startAutomationTestWorkers();
  // Meta kanali o'rniga TEST adapterining nusxasi (6.6.4: `channels` ichida bo'lishi kerak).
  if (!getAdapter('TELEGRAM'))
    registerChannelAdapter({ ...testChannelAdapter, channel: 'TELEGRAM' });
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedAutomation();
  // Boshqa qoidalar bu testlarga aralashmasin (o'chiriladiganlari).
  const off = listRules()
    .filter((r) => r.canDisable !== false && !MINE.includes(r.key))
    .map((r) => r.key);
  await prisma.automationRule.updateMany({ where: { key: { in: off } }, data: { enabled: false } });
});

async function stageId(role: string) {
  return (await stagesOf('RETAIL')).find((s) => s.role === role)!.id;
}

/** Mas'ulli `RETAIL` mijoz va `OPEN` murojaat (`createdAt` — berilgan vaqt). */
async function retail(createdAt: Date, o: { ownerId?: string } = {}) {
  const owner = o.ownerId ?? (await staff('OPERATOR')).user.id;
  const c = await clientWithDeal({ ownerId: owner });
  await prisma.deal.update({ where: { id: c.dealId }, data: { createdAt } });
  return { ...c, ownerId: owner };
}

/** Xodim qo'lda yozdi (`message.sent`, USER) — 6-modul tarqatuvchisiga to'g'ridan. */
async function staffWrote(c: { clientId: string; dealId: string; ownerId: string }, when: Date) {
  const messageId = randomUUID();
  fakeNow(when);
  await dispatch('message.sent', {
    messageId,
    clientId: c.clientId,
    dealId: c.dealId,
    segment: 'RETAIL',
    authorType: 'USER',
    userId: c.ownerId,
    channel: 'TEST',
    accountId: null,
    at: when.toISOString(),
  });
  return `${c.clientId}.${messageId}`;
}

async function clientWrote(
  clientId: string,
  when: Date,
  o: { channel?: Channel; accountId?: string; text?: string } = {},
) {
  fakeNow(when);
  await dispatch('message.received', {
    messageId: randomUUID(),
    clientId,
    dealId: null,
    segment: 'RETAIL',
    channel: o.channel ?? 'TEST',
    accountId: o.accountId ?? null,
    identityId: null,
    type: 'TEXT',
    kind: 'MESSAGE',
    textPreview: o.text ?? 'Salom',
    occurredAt: when.toISOString(),
    ownerIdAtReceive: null,
    isNewClient: false,
    isNewDeal: false,
  });
}

async function talked(clientId: string, when: Date) {
  fakeNow(when);
  await dispatch('call.completed', {
    callId: randomUUID(),
    clientId,
    segment: 'RETAIL',
    userId: null,
    direction: 'OUTBOUND',
    result: 'ANSWERED',
    talkSec: 40,
    startedAt: plus(when, -60_000).toISOString(),
    endedAt: when.toISOString(),
  });
}

const openTasks = (clientId: string) =>
  prisma.task.findMany({ where: { clientId, status: 'OPEN' }, orderBy: { id: 'asc' } });
const lineCodes = (t: { autoLines: unknown }) =>
  (t.autoLines as Array<{ code: string }>).map((l) => l.code);
const dealRow = (id: string) => prisma.deal.findUniqueOrThrow({ where: { id } });

// ---------------------------------------------------------------------------------------------
describe('silence_15min (6.6.2)', () => {
  const KEY = 'silence_15min';
  beforeEach(async () => {
    await setRule(KEY, { enabled: true, enabledAt: day(-10, '09:00') });
    await setRule('follow_up_chain', { enabled: false, enabledAt: null });
  });

  it('eski tartib: silence_1 → yana → FOLLOW_UP + silence_2 (ertaga 10:00) → silence_3', async () => {
    const c = await retail(day(-1, '10:00'));
    const k1 = await staffWrote(c, day(0, '11:00'));
    const j = await jobOf(KEY, k1);
    expect(j!.dueAt).toEqual(day(0, '11:15'));
    await runJob(KEY, k1, day(0, '11:15'));
    let tasks = await openTasks(c.clientId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.autoKind).toBe('SILENCE_1');
    expect(lineCodes(tasks[0]!)).toEqual(['task.auto.silence_1']);
    expect(tasks[0]!.ownerId).toBe(c.ownerId);
    expect(tasks[0]!.dueAt).toEqual(day(0, '11:15'));

    // Xodim yana yozdi (avto-vazifa yopiladi — 3-modul), mijoz yana jim.
    await closeAutoTasksOnContact({
      clientId: c.clientId,
      via: 'MESSAGE',
      at: day(0, '11:20'),
      userId: c.ownerId,
    });
    const k2 = await staffWrote(c, day(0, '11:20'));
    await runJob(KEY, k2, day(0, '11:35'));
    const d2 = await dealRow(c.dealId);
    expect(d2.stageId).toBe(await stageId('FOLLOW_UP'));
    const ev = await prisma.clientEvent.findFirst({
      where: { dealId: c.dealId, type: 'deal.stage_changed' },
      orderBy: { id: 'desc' },
    });
    expect(ev).toMatchObject({ actorType: 'SYSTEM', data: { reason: 'silence.second' } });
    tasks = await openTasks(c.clientId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.autoKind).toBe('SILENCE_2');
    expect(tasks[0]!.dueAt).toEqual(day(1, '10:00'));

    await closeAutoTasksOnContact({
      clientId: c.clientId,
      via: 'MESSAGE',
      at: day(0, '11:40'),
      userId: c.ownerId,
    });
    const k3 = await staffWrote(c, day(0, '11:40'));
    await runJob(KEY, k3, day(0, '11:55'));
    tasks = await openTasks(c.clientId);
    expect(tasks.map((t) => t.autoKind)).toEqual(['SILENCE_3']);
    expect(lineCodes(tasks[0]!)).toEqual(['task.auto.silence_3']);
    const f = await firings(KEY);
    expect(f.map((x) => x.status)).toEqual(['DONE', 'DONE', 'DONE']);
    expect(f.map((x) => (x.data as { n: number }).n)).toEqual([1, 2, 3]);
  });

  it('mijoz yozsa yoki gaplashilsa hisob 1 dan boshlanadi', async () => {
    const c = await retail(day(-1, '10:00'));
    await runJob(KEY, await staffWrote(c, day(0, '11:00')), day(0, '11:15'));
    await clientWrote(c.clientId, day(0, '11:30'));
    await closeAutoTasksOnContact({
      clientId: c.clientId,
      via: 'MESSAGE',
      at: day(0, '11:40'),
      userId: null,
    });
    await runJob(KEY, await staffWrote(c, day(0, '11:40')), day(0, '11:55'));
    await talked(c.clientId, day(0, '12:00'));
    await closeAutoTasksOnContact({
      clientId: c.clientId,
      via: 'CALL',
      at: day(0, '12:05'),
      userId: null,
    });
    await runJob(KEY, await staffWrote(c, day(0, '12:05')), day(0, '12:20'));
    const f = await firings(KEY);
    expect(f.map((x) => [x.status, (x.data as { n: number }).n])).toEqual([
      ['DONE', 1],
      ['DONE', 1],
      ['DONE', 1],
    ]);
    expect((await dealRow(c.dealId)).stageId).not.toBe(await stageId('FOLLOW_UP'));
  });

  it('19:50 xabar → tekshiruv ertasi 09:00 (ish vaqti boshlanishi)', async () => {
    const c = await retail(day(-1, '10:00'));
    const k = await staffWrote(c, day(0, '19:50'));
    const out = await runJob(KEY, k, day(0, '20:05'));
    expect(out).toEqual({ rescheduleAt: day(1, '09:00') });
    expect(await openTasks(c.clientId)).toHaveLength(0);
    expect(await firings(KEY)).toHaveLength(0);
    await runJob(KEY, k, day(1, '09:00'));
    const t = await openTasks(c.clientId);
    expect(t.map((x) => x.autoKind)).toEqual(['SILENCE_1']);
  });

  it('3 kundan eski xabar → hech narsa (EXPIRED)', async () => {
    const c = await retail(day(-5, '10:00'));
    const k = await staffWrote(c, day(-4, '11:00'));
    await runJob(KEY, k, day(0, '11:00'));
    expect(await openTasks(c.clientId)).toHaveLength(0);
    expect((await firings(KEY)).map((f) => [f.status, f.reason])).toEqual([['SKIPPED', 'EXPIRED']]);
  });

  it("kelajak qo'lda vazifa yoki pauza → vazifa yo'q", async () => {
    const a = await retail(day(-1, '10:00'));
    const { actor } = await staff('ADMIN');
    fakeNow(day(0, '10:00'));
    await manualTask(actor, a.clientId, 'FIND_PRODUCT', day(2, '10:00'));
    await runJob(KEY, await staffWrote(a, day(0, '11:00')), day(0, '11:15'));
    expect((await openTasks(a.clientId)).filter((t) => t.origin === 'AUTO')).toHaveLength(0);

    const b = await retail(day(-1, '10:00'));
    await prisma.client.update({
      where: { id: b.clientId },
      data: { pausedUntil: day(3, '10:00') },
    });
    await runJob(KEY, await staffWrote(b, day(0, '11:00')), day(0, '11:15'));
    expect(await openTasks(b.clientId)).toHaveLength(0);
    const f = await firings(KEY);
    expect(f.map((x) => x.reason).sort()).toEqual(['FUTURE_TASK', 'PAUSED']);
  });

  it('bloklangan mijoz, Optom va yangiroq xabar (SUPERSEDED)', async () => {
    const a = await retail(day(-1, '10:00'));
    await prisma.client.update({ where: { id: a.clientId }, data: { isBlocked: true } });
    await runJob(KEY, await staffWrote(a, day(0, '11:00')), day(0, '11:15'));

    const b = await retail(day(-1, '10:00'));
    const k1 = await staffWrote(b, day(0, '11:00'));
    await staffWrote(b, day(0, '11:05'));
    await runJob(KEY, k1, day(0, '11:15'));

    fakeNow(day(0, '11:00'));
    await dispatch('message.sent', {
      messageId: randomUUID(),
      clientId: b.clientId,
      dealId: b.dealId,
      segment: 'WHOLESALE',
      authorType: 'USER',
      userId: null,
      channel: 'TEST',
      accountId: null,
      at: day(0, '11:00').toISOString(),
    });
    const f = await firings(KEY);
    expect(f.map((x) => x.reason).sort()).toEqual(['CLIENT_BLOCKED', 'SUPERSEDED']);
    expect(await openTasks(a.clientId)).toHaveLength(0);
    expect(await openTasks(b.clientId)).toHaveLength(0);
  });

  it('idempotent: job ikki marta va parallel → bitta firing, bitta vazifa', async () => {
    const c = await retail(day(-1, '10:00'));
    const k = await staffWrote(c, day(0, '11:00'));
    const j = await jobOf(KEY, k);
    fakeNow(day(0, '11:15'));
    await Promise.all([
      processRuleJob(ruleDef(KEY), j!.data),
      processRuleJob(ruleDef(KEY), j!.data),
    ]);
    await processRuleJob(ruleDef(KEY), j!.data);
    expect(await firings(KEY)).toHaveLength(1);
    expect(await openTasks(c.clientId)).toHaveLength(1);
  });

  it("RECONCILE: job yo'qolgan xabar uchun qayta qo'yiladi", async () => {
    const c = await retail(day(-1, '10:00'));
    const k = await staffWrote(c, day(0, '11:00'));
    await (await jobOf(KEY, k))!.job.remove();
    fakeNow(day(0, '12:00'));
    await runSweep(KEY, 'RECONCILE');
    const j = await jobOf(KEY, k);
    expect(j).not.toBeNull();
    expect(j!.data.data).toMatchObject({ clientId: c.clientId, at: day(0, '11:00').toISOString() });
    // Vaqti o'tgan: darhol (navbat o'tgan vaqtni «hozir» qiladi).
    expect(j!.dueAt.getTime()).toBeLessThanOrEqual(day(0, '12:00').getTime());
  });

  it("FOLLOW_UP roli yo'q bo'lsa: bosqich o'zgarmaydi, faqat vazifa", async () => {
    const c = await retail(day(-1, '10:00'));
    await prisma.pipelineStage.update({
      where: { id: await stageId('FOLLOW_UP') },
      data: { role: null },
    });
    await runJob(KEY, await staffWrote(c, day(0, '11:00')), day(0, '11:15'));
    await closeAutoTasksOnContact({
      clientId: c.clientId,
      via: 'MESSAGE',
      at: day(0, '11:20'),
      userId: null,
    });
    const before = (await dealRow(c.dealId)).stageId;
    await runJob(KEY, await staffWrote(c, day(0, '11:20')), day(0, '11:35'));
    expect((await dealRow(c.dealId)).stageId).toBe(before);
    expect((await openTasks(c.clientId)).map((t) => t.autoKind)).toEqual(['SILENCE_2']);
    const f = await firings(KEY);
    expect(f[1]!.data).toMatchObject({ n: 2, notice: 'STAGE_ROLE_MISSING' });
  });
});

// ---------------------------------------------------------------------------------------------
describe('silence_15min — yangi tartib (lid zanjiri)', () => {
  const KEY = 'silence_15min';
  beforeEach(async () => {
    await setRule(KEY, { enabled: true, enabledAt: day(-10, '09:00') });
    await setRule('follow_up_chain', { enabled: true, enabledAt: day(-2, '09:00') });
  });

  it('faqat zanjir yoqilgandan keyin ochilgan murojaatlar; 3-jimlik → FOLLOW_UP vazifasiz', async () => {
    const old = await retail(day(-3, '10:00'));
    await runJob(KEY, await staffWrote(old, day(0, '11:00')), day(0, '11:15'));
    expect(lineCodes((await openTasks(old.clientId))[0]!)).toEqual(['task.auto.silence_1']);

    const c = await retail(day(-1, '10:00'));
    await runJob(KEY, await staffWrote(c, day(0, '11:00')), day(0, '11:15'));
    let t = await openTasks(c.clientId);
    expect(lineCodes(t[0]!)).toEqual(['task.auto.silence_1_chain']);
    await closeAutoTasksOnContact({
      clientId: c.clientId,
      via: 'MESSAGE',
      at: day(0, '11:20'),
      userId: null,
    });
    await runJob(KEY, await staffWrote(c, day(0, '11:20')), day(0, '11:35'));
    t = await openTasks(c.clientId);
    expect(t.map((x) => x.autoKind)).toEqual(['SILENCE_2']);
    expect(lineCodes(t[0]!)).toEqual(['task.auto.silence_2_chain']);
    expect(t[0]!.dueAt).toEqual(day(0, '11:35'));
    await closeAutoTasksOnContact({
      clientId: c.clientId,
      via: 'MESSAGE',
      at: day(0, '11:40'),
      userId: null,
    });
    await runJob(KEY, await staffWrote(c, day(0, '11:40')), day(0, '11:55'));
    expect((await dealRow(c.dealId)).stageId).toBe(await stageId('FOLLOW_UP'));
    expect(await openTasks(c.clientId)).toHaveLength(0);
    await settle();
    const chain = await prisma.followUpChain.findFirst({ where: { dealId: c.dealId } });
    expect(chain).toMatchObject({ status: 'ACTIVE', step: 0 });
    expect(chain!.nextStepAt).toEqual(day(1, '10:00'));

    // 4-jimlik → SKIPPED CHAIN_ACTIVE.
    await runJob(KEY, await staffWrote(c, day(0, '12:00')), day(0, '12:15'));
    const f = (await firings(KEY)).filter((x) => x.clientId === c.clientId);
    expect(f.map((x) => x.reason ?? x.status)).toEqual(['DONE', 'DONE', 'DONE', 'CHAIN_ACTIVE']);
  });
});

// ---------------------------------------------------------------------------------------------
describe('follow_up_chain (6.6.3)', () => {
  const KEY = 'follow_up_chain';
  beforeEach(async () => {
    await setRule(KEY, { enabled: true, enabledAt: day(-2, '09:00') });
  });

  async function enterFollowUp(when: Date) {
    const c = await retail(day(-1, '10:00'));
    const { actor } = await staff('ADMIN');
    fakeNow(when);
    await changeDealStage(c.dealId, { stageId: await stageId('FOLLOW_UP') }, actor);
    await settle();
    return { ...c, actor };
  }
  const chainOf = (dealId: string) =>
    prisma.followUpChain.findFirstOrThrow({ where: { dealId }, orderBy: { id: 'desc' } });

  it('09:30 kirdi → 1-qadam bugun 10:00; 11:00 kirdi → ertaga 10:00', async () => {
    const a = await enterFollowUp(day(0, '09:30'));
    expect((await chainOf(a.dealId)).nextStepAt).toEqual(day(0, '10:00'));
    const b = await enterFollowUp(day(0, '11:00'));
    expect((await chainOf(b.dealId)).nextStepAt).toEqual(day(1, '10:00'));
    expect(firstStepAt(day(0, '10:00'), { stepTime: '10:00', days: 2, batchSize: 25 }, TZ)).toEqual(
      day(1, '10:00'),
    );
  });

  it('1 → 2 → 3-qadam: vazifalar, oxirida LOST auto_follow_up_2d', async () => {
    const c = await enterFollowUp(day(0, '09:30'));
    fakeNow(day(0, '10:00'));
    await runSweep(KEY);
    let ch = await chainOf(c.dealId);
    expect(ch).toMatchObject({ status: 'ACTIVE', step: 1 });
    expect(ch.nextStepAt).toEqual(day(1, '10:00'));
    const t1 = (await openTasks(c.clientId)).find((t) => t.autoKind === 'CHAIN_STEP')!;
    expect(lineCodes(t1)).toEqual(['task.auto.follow_up_1_call']);
    expect(t1.closeOnlyByCall).toBe(true);

    fakeNow(day(1, '10:00'));
    await runSweep(KEY);
    ch = await chainOf(c.dealId);
    expect(ch.step).toBe(2);
    const old = await prisma.task.findUniqueOrThrow({ where: { id: t1.id } });
    expect(old.status).not.toBe('OPEN');
    expect(old.closeReason).toBe('CHAIN_NEXT_STEP');
    const t2 = (await openTasks(c.clientId)).find((t) => t.autoKind === 'CHAIN_STEP')!;
    expect(lineCodes(t2)).toEqual(['task.auto.follow_up_2_call']);

    fakeNow(day(2, '10:00'));
    await runSweep(KEY);
    const d = await dealRow(c.dealId);
    expect(d.status).toBe('LOST');
    expect(d.lostReasonCode).toBe('NO_ANSWER');
    const ev = await prisma.clientEvent.findFirst({
      where: { dealId: c.dealId, type: 'deal.lost' },
    });
    expect(ev).toMatchObject({ actorType: 'SYSTEM', data: { commentCode: 'auto_follow_up_2d' } });
    expect((await chainOf(c.dealId)).status).toBe('DONE');
    expect(await openTasks(c.clientId)).toHaveLength(0);
    const f = await firings(KEY);
    expect(f.map((x) => [x.step, x.status])).toEqual([
      [1, 'DONE'],
      [2, 'DONE'],
      [3, 'DONE'],
    ]);
  });

  it('oxirgi qadamda xodim bir vaqtda bosqichni o‘zgartirsa — murojaat yopilmaydi (tekshiruv)', async () => {
    const c = await enterFollowUp(day(0, '09:30'));
    fakeNow(day(0, '10:00'));
    await runSweep(KEY);
    fakeNow(day(1, '10:00'));
    await runSweep(KEY);
    expect((await chainOf(c.dealId)).step).toBe(2);
    const other = await stageId('PRICE_GIVEN');
    // Xodim tranzaksiyasi: mijoz va murojaat qatorini qulflab bosqichni o'zgartiradi, commit
    // avtomatika o'tishi boshlangandan keyin bo'ladi.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const lockedP = new Promise<void>((r) => (locked = r));
    const staffTx = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${c.clientId}::uuid FOR NO KEY UPDATE`;
        await tx.$queryRaw`SELECT id FROM "Deal" WHERE id = ${c.dealId}::uuid FOR UPDATE`;
        await tx.deal.update({ where: { id: c.dealId }, data: { stageId: other } });
        locked();
        await gate;
      },
      { timeout: 20_000 },
    );
    await lockedP;
    fakeNow(day(2, '10:00'));
    const sweep = runSweep(KEY);
    await new Promise((r) => setTimeout(r, 400));
    release();
    await staffTx;
    await sweep;
    const d = await dealRow(c.dealId);
    expect(d.status).toBe('OPEN');
    expect(d.stageId).toBe(other);
  });

  it('mijoz yozsa zanjir STOPPED, ochiq qadam vazifasi yopiladi', async () => {
    const c = await enterFollowUp(day(0, '09:30'));
    fakeNow(day(0, '10:00'));
    await runSweep(KEY);
    await clientWrote(c.clientId, day(0, '12:00'));
    const ch = await chainOf(c.dealId);
    expect(ch).toMatchObject({ status: 'STOPPED', stopReason: 'CLIENT_RESPONDED' });
    const t = await prisma.task.findUniqueOrThrow({ where: { id: ch.currentTaskId! } });
    expect(t.status).not.toBe('OPEN');
    expect(t.closeReason).toBe('CHAIN_STOPPED');
  });

  it('xodim vazifani +5 kunga surdi → WAITING, 5 kundan keyin 2 kun hisobi qaytadan', async () => {
    const c = await enterFollowUp(day(0, '09:30'));
    fakeNow(day(0, '10:00'));
    await runSweep(KEY);
    const ch1 = await chainOf(c.dealId);
    const t = await prisma.task.findUniqueOrThrow({ where: { id: ch1.currentTaskId! } });
    fakeNow(day(0, '10:30'));
    await patchTask(c.actor, t.id, { dueAt: day(5, '10:30'), version: t.version });
    await settle();
    let ch = await chainOf(c.dealId);
    expect(ch.status).toBe('WAITING');
    expect(ch.waitUntil).toEqual(day(5, '10:30'));
    expect(ch.nextStepAt).toEqual(day(5, '10:30'));

    fakeNow(day(1, '10:00'));
    await runSweep(KEY);
    expect((await chainOf(c.dealId)).step).toBe(1); // kutmoqda: qadam yo'q

    fakeNow(day(5, '10:31'));
    await runSweep(KEY);
    ch = await chainOf(c.dealId);
    expect(ch).toMatchObject({ status: 'ACTIVE', step: 0 });
    expect(ch.anchorAt).toEqual(day(5, '10:30'));
    expect(ch.nextStepAt).toEqual(day(6, '10:00'));

    fakeNow(day(6, '10:00'));
    await runSweep(KEY);
    expect((await chainOf(c.dealId)).step).toBe(1);
    fakeNow(day(7, '10:00'));
    await runSweep(KEY);
    expect((await chainOf(c.dealId)).step).toBe(2);
    fakeNow(day(8, '10:00'));
    await runSweep(KEY);
    expect((await dealRow(c.dealId)).status).toBe('LOST');
  });

  it("pauza → kutadi; bloklash, chiqish va qoida o'chirilishi → to'xtaydi", async () => {
    const p = await enterFollowUp(day(0, '09:30'));
    await prisma.client.update({
      where: { id: p.clientId },
      data: { pausedUntil: day(3, '12:00') },
    });
    fakeNow(day(0, '10:00'));
    await runSweep(KEY);
    expect(await chainOf(p.dealId)).toMatchObject({ status: 'WAITING', step: 0 });

    const b = await enterFollowUp(day(0, '09:30'));
    await prisma.client.update({ where: { id: b.clientId }, data: { isBlocked: true } });
    await dispatch('client.updated', { clientId: b.clientId, fields: ['isBlocked'] });
    expect(await chainOf(b.dealId)).toMatchObject({
      status: 'STOPPED',
      stopReason: 'CLIENT_EXCLUDED',
    });

    const l = await enterFollowUp(day(0, '09:30'));
    await changeDealStage(l.dealId, { stageId: await stageId('PRICE_GIVEN') }, l.actor);
    await settle();
    expect(await chainOf(l.dealId)).toMatchObject({ status: 'STOPPED', stopReason: 'LEFT_STAGE' });

    const r = await enterFollowUp(day(0, '09:30'));
    await dispatch('automation.rule_changed', {
      key: KEY,
      enabled: false,
      dryRun: false,
      actorId: null,
    });
    expect(await chainOf(r.dealId)).toMatchObject({
      status: 'STOPPED',
      stopReason: 'RULE_DISABLED',
    });
    expect(await chainOf(p.dealId)).toMatchObject({
      status: 'STOPPED',
      stopReason: 'RULE_DISABLED',
    });
  });

  it("parallel ikki o'tish → qadam bir marta; bir o'tishda ko'pi bilan 25 ta", async () => {
    const c = await enterFollowUp(day(0, '09:30'));
    fakeNow(day(0, '10:00'));
    await Promise.all([runSweep(KEY), runSweep(KEY)]);
    await runSweep(KEY);
    expect((await chainOf(c.dealId)).step).toBe(1);
    expect((await openTasks(c.clientId)).filter((t) => t.autoKind === 'CHAIN_STEP')).toHaveLength(
      1,
    );
    expect(await firings(KEY)).toHaveLength(1);

    // 26 ta zanjir (to'g'ridan bazada) — bir o'tishda 25 tasi.
    const fu = await stageId('FOLLOW_UP');
    for (let i = 0; i < 26; i++) {
      const x = await retail(day(-1, '10:00'));
      await prisma.deal.update({ where: { id: x.dealId }, data: { stageId: fu } });
      await prisma.followUpChain.create({
        data: {
          dealId: x.dealId,
          clientId: x.clientId,
          status: 'ACTIVE',
          enteredAt: day(0, '09:00'),
          anchorAt: day(0, '09:00'),
          nextStepAt: day(0, '10:00'),
        },
      });
    }
    fakeNow(day(0, '10:05'));
    await runSweep(KEY);
    const stepped = await prisma.followUpChain.count({
      where: { step: 1, dealId: { not: c.dealId } },
    });
    expect(stepped).toBe(25);
    await runSweep(KEY);
    expect(await prisma.followUpChain.count({ where: { step: 1 } })).toBe(27);
  });
});

// ---------------------------------------------------------------------------------------------
describe('stale_lead_close (6.6.4)', () => {
  const KEY = 'stale_lead_close';
  let tgAcc = '';
  let tgWindowAcc = '';
  beforeEach(async () => {
    await setRule(KEY, { enabled: true, enabledAt: day(-30, '09:00') });
    const mk = async (name: string, config: Record<string, unknown>) => {
      const ls = await prisma.leadSource.create({
        data: {
          type: 'CHANNEL',
          channel: 'TELEGRAM',
          segment: 'RETAIL',
          name,
          slug: `${name}-${randomUUID()}`,
        },
      });
      const acc = await prisma.channelAccount.create({
        data: {
          channel: 'TELEGRAM',
          name,
          externalAccountId: `${name}-${randomUUID()}`,
          leadSourceId: ls.id,
          config: config as Prisma.InputJsonObject,
        },
      });
      return acc.id;
    };
    // Javob oynasisiz (xabar ketadi) va Meta kabi 24 soatlik oynali (WINDOW_CLOSED).
    tgAcc = await mk('tg-open', { capabilities: { replyWindow: null } });
    tgWindowAcc = await mk('tg-window', {});
  });

  /** 9 kun oldin mijoz yozgan, 8 kun oldin xodim javob bergan, mijoz jim. */
  async function stale(o: { text?: string; account?: string; kind?: 'MESSAGE' | 'COMMENT' } = {}) {
    const c = await retail(day(-10, '10:00'));
    const accountId = o.account ?? tgAcc;
    await prisma.clientIdentity.create({
      data: { clientId: c.clientId, channel: 'TELEGRAM', accountId, externalId: randomUUID() },
    });
    fakeNow(day(-9, '11:00'));
    await dispatch('message.received', {
      messageId: randomUUID(),
      clientId: c.clientId,
      dealId: c.dealId,
      segment: 'RETAIL',
      channel: 'TELEGRAM',
      accountId,
      identityId: null,
      type: 'TEXT',
      kind: o.kind ?? 'MESSAGE',
      textPreview: o.text ?? 'Salom, Cobalt uchun bampar bormi?',
      occurredAt: day(-9, '11:00').toISOString(),
      ownerIdAtReceive: null,
      isNewClient: false,
      isNewDeal: false,
    });
    await staffWrote(c, day(-8, '11:00'));
    return c;
  }
  const finals = (clientId: string) =>
    prisma.message.findMany({ where: { clientId, purpose: 'STALE_LEAD_FINAL' } });

  it('7+ kun jim → bitta yakuniy xabar (AI), faqat 10:00–18:00; kirillcha → ruscha', async () => {
    const uz = await stale();
    const ru = await stale({ text: 'Здравствуйте, есть бампер на Кобальт?' });
    const comment = await stale({ kind: 'COMMENT' });
    fakeNow(day(0, '09:30'));
    await runSweep(KEY);
    expect(await firings(KEY)).toHaveLength(0);

    fakeNow(day(0, '11:00'));
    await runSweep(KEY);
    const [m1] = await finals(uz.clientId);
    const [m2] = await finals(ru.clientId);
    expect(m1).toMatchObject({ authorType: 'AI', channel: 'TELEGRAM' });
    expect(m1!.text).toContain('Assalomu alaykum');
    expect(m2!.text).toContain('Здравствуйте');
    expect(await finals(comment.clientId)).toHaveLength(0);

    // Shu jimlik epizodiga ikkinchi xabar yo'q.
    fakeNow(day(0, '12:00'));
    await runSweep(KEY);
    expect(await finals(uz.clientId)).toHaveLength(1);
    expect((await firings(KEY)).filter((f) => f.status === 'DONE')).toHaveLength(2);
  });

  it('yakuniydan keyin 2 kun jim → LOST auto_9d; mijoz yozsa yopilmaydi', async () => {
    const a = await stale({ account: tgWindowAcc });
    const b = await stale({ account: tgWindowAcc });
    fakeNow(day(0, '11:00'));
    await runSweep(KEY);
    const f = await firings(KEY);
    expect(f.map((x) => [x.status, (x.data as { notice?: string }).notice])).toEqual([
      ['DONE', 'WINDOW_CLOSED'],
      ['DONE', 'WINDOW_CLOSED'],
    ]);
    await clientWrote(b.clientId, day(1, '12:00'), { channel: 'TELEGRAM', accountId: tgWindowAcc });

    fakeNow(day(2, '10:59'));
    await runSweep(KEY);
    expect((await dealRow(a.dealId)).status).toBe('OPEN');
    fakeNow(day(2, '11:01'));
    await runSweep(KEY);
    const d = await dealRow(a.dealId);
    expect(d.status).toBe('LOST');
    expect(d.lostReasonCode).toBe('NO_ANSWER');
    const ev = await prisma.clientEvent.findFirst({
      where: { dealId: a.dealId, type: 'deal.lost' },
    });
    expect(ev).toMatchObject({ data: { commentCode: 'auto_9d' } });
    expect((await dealRow(b.dealId)).status).toBe('OPEN');
    const closes = (await firings(KEY)).filter((x) => x.dedupeKey.startsWith('close.'));
    expect(closes.map((x) => [x.dealId, x.status, x.reason])).toEqual(
      expect.arrayContaining([
        [a.dealId, 'DONE', null],
        [b.dealId, 'SKIPPED', 'REPLIED'],
      ]),
    );
  });

  it('yopish paytida xodim bir vaqtda mijozni pauzaga qo‘ysa — murojaat yopilmaydi (tekshiruv)', async () => {
    const a = await stale({ account: tgWindowAcc });
    fakeNow(day(0, '11:00'));
    await runSweep(KEY);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const lockedP = new Promise<void>((r) => (locked = r));
    // Xodim tranzaksiyasi: mijoz qatorini qulflab «kelishilgan sana» (pauza) qo'yadi, commit
    // avtomatika o'tishi boshlangandan keyin bo'ladi.
    const staffTx = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Client" WHERE id = ${a.clientId}::uuid FOR NO KEY UPDATE`;
        await tx.client.update({
          where: { id: a.clientId },
          data: { pausedUntil: day(10, '10:00') },
        });
        locked();
        await gate;
      },
      { timeout: 20_000 },
    );
    await lockedP;
    fakeNow(day(2, '11:01'));
    const sweep = runSweep(KEY);
    await new Promise((r) => setTimeout(r, 400));
    release();
    await staffTx;
    await sweep;
    expect((await dealRow(a.dealId)).status).toBe('OPEN');
  });

  it("bir o'tishda ko'pi bilan 30 ta; bloklangan va pauzadagi mijozga yo'q", async () => {
    const blocked = await stale({ account: tgWindowAcc });
    await prisma.client.update({ where: { id: blocked.clientId }, data: { isBlocked: true } });
    const paused = await stale({ account: tgWindowAcc });
    await prisma.client.update({
      where: { id: paused.clientId },
      data: { pausedUntil: day(5, '10:00') },
    });
    for (let i = 0; i < 31; i++) await stale({ account: tgWindowAcc });
    fakeNow(day(0, '11:00'));
    await Promise.all([runSweep(KEY), runSweep(KEY)]);
    let f = await firings(KEY);
    expect(f).toHaveLength(30);
    expect(f.some((x) => x.clientId === blocked.clientId || x.clientId === paused.clientId)).toBe(
      false,
    );
    fakeNow(day(0, '12:00'));
    await runSweep(KEY);
    f = await firings(KEY);
    expect(f).toHaveLength(31);
  });
});
