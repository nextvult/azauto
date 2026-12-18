import { randomUUID } from 'node:crypto';
import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Channel } from '@azauto/shared';
import { prisma, type Prisma } from '../../lib/prisma.js';
import { addDays } from '../../lib/time.js';
import { getAdapter, registerChannelAdapter } from '../conversations/channels.js';
import { testChannelAdapter } from '../conversations/testChannel.adapter.js';
import { listRules } from './engine/registry.js';
import { processRuleJob } from './engine/runner.js';
import { autoMessageDedupeKey } from './rules/stage_auto_message.rule.js';
import { stagesOf } from '../../../test/crm.js';
import { clientWithDeal, staff } from '../../../test/tasks.js';
import {
  at,
  dispatch,
  fakeNow,
  firings,
  jobOf,
  jobsOf,
  plus,
  ruleDef,
  runJob,
  runSweep,
  seedAutomation,
  setRule,
  startAutomationTestWorkers,
} from '../../../test/automation.js';

/** 6.15 «Avtoxabar, avtojavob»: `stage_auto_message` (6.6.14) va `night_autoreply` (6.6.15). */

const D = '2027-01-12';
const day = (n: number, time: string) => at(addDays(D, n), time);
const MINE = ['stage_auto_message', 'night_autoreply'];
const SAM = 'stage_auto_message';
const NAR = 'night_autoreply';

let workers: Worker[] = [];
let tgAcc = '';
beforeAll(() => {
  workers = startAutomationTestWorkers();
  // Haqiqiy Telegram o'rniga TEST adapterining nusxasi (avtoxabar kanallari ro'yxatida bo'lishi uchun).
  if (!getAdapter('TELEGRAM'))
    registerChannelAdapter({ ...testChannelAdapter, channel: 'TELEGRAM' });
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedAutomation();
  const off = listRules()
    .filter((r) => r.canDisable !== false && !MINE.includes(r.key))
    .map((r) => r.key);
  await prisma.automationRule.updateMany({ where: { key: { in: off } }, data: { enabled: false } });
  const ls = await prisma.leadSource.create({
    data: {
      type: 'CHANNEL',
      channel: 'TELEGRAM',
      segment: 'RETAIL',
      name: 'tg',
      slug: `tg-${randomUUID()}`,
    },
  });
  tgAcc = (
    await prisma.channelAccount.create({
      data: {
        channel: 'TELEGRAM',
        name: 'tg',
        externalAccountId: `tg-${randomUUID()}`,
        leadSourceId: ls.id,
        config: { capabilities: { replyWindow: null } },
      },
    })
  ).id;
});
afterEach(() => {
  vi.useRealTimers();
});

type C = { clientId: string; dealId: string; ownerId: string };

/** Mas'ulli `RETAIL` mijoz, `OPEN` murojaat (bosqichga `since` da kirgan), Telegram profili. */
async function client(since: Date, o: { segment?: 'RETAIL' | 'WHOLESALE' } = {}): Promise<C> {
  const owner = (await staff('OPERATOR')).user.id;
  const c = await clientWithDeal({ ownerId: owner, segment: o.segment ?? 'RETAIL' });
  await prisma.deal.update({
    where: { id: c.dealId },
    data: { createdAt: since, stageChangedAt: since },
  });
  await prisma.clientIdentity.create({
    data: { clientId: c.clientId, channel: 'TELEGRAM', accountId: tgAcc, externalId: randomUUID() },
  });
  return { ...c, ownerId: owner };
}

async function clientWrote(
  c: C,
  when: Date,
  o: { channel?: Channel; kind?: 'MESSAGE' | 'COMMENT'; segment?: 'RETAIL' | 'WHOLESALE' } = {},
) {
  const messageId = randomUUID();
  fakeNow(when);
  await dispatch('message.received', {
    messageId,
    clientId: c.clientId,
    dealId: c.dealId,
    segment: o.segment ?? 'RETAIL',
    channel: o.channel ?? 'TELEGRAM',
    accountId: tgAcc,
    identityId: null,
    type: 'TEXT',
    kind: o.kind ?? 'MESSAGE',
    textPreview: 'Salom',
    occurredAt: when.toISOString(),
    ownerIdAtReceive: c.ownerId,
    isNewClient: false,
    isNewDeal: false,
  });
  return messageId;
}

async function staffWrote(c: C, when: Date) {
  fakeNow(when);
  await dispatch('message.sent', {
    messageId: randomUUID(),
    clientId: c.clientId,
    dealId: c.dealId,
    segment: 'RETAIL',
    authorType: 'USER',
    userId: c.ownerId,
    channel: 'TELEGRAM',
    accountId: tgAcc,
    at: when.toISOString(),
  });
}

const sent = (clientId: string, purpose: string) =>
  prisma.message.findMany({ where: { clientId, purpose, direction: 'OUT' } });

describe('stage_auto_message (6.6.14)', () => {
  let stage1 = '';
  let stage2 = '';
  beforeEach(async () => {
    const st = await stagesOf('RETAIL');
    stage1 = st[0]!.id;
    stage2 = st[1]!.id;
  });

  const amRule = (data: Partial<Prisma.AutoMessageRuleUncheckedCreateInput> = {}) =>
    prisma.autoMessageRule.create({
      data: {
        segment: 'RETAIL',
        stageId: stage1,
        enabled: true,
        delayHours: 12,
        maxPerDeal: 1,
        sendFrom: '09:00',
        sendTo: '19:00',
        textUz: 'Avtoxabar uz',
        textRu: 'Автосообщение',
        ...data,
      },
    });

  /** Navbatdagi (bitta) avtoxabar job'ining kaliti. */
  async function onlyJob() {
    const jobs = await jobsOf(SAM);
    expect(jobs).toHaveLength(1);
    return (jobs[0]!.data as { dedupeKey: string }).dedupeKey;
  }

  it('12 soat, 09:00–19:00: xodim 20:00 da yozdi → muddat 08:00, oyna yopiq → 09:00 da ketadi (AUTO)', async () => {
    const r = await amRule();
    const c = await client(day(-1, '10:00'));
    await clientWrote(c, day(0, '19:30'));
    await staffWrote(c, day(0, '20:00'));
    const key = autoMessageDedupeKey(c.dealId, r.id, day(0, '20:00'));
    const j = await jobOf(SAM, key);
    expect(j!.dueAt.getTime()).toBe(day(1, '08:00').getTime());

    expect(await runJob(SAM, key, day(1, '08:00'))).toEqual({ rescheduleAt: day(1, '09:00') });
    expect(await sent(c.clientId, 'STAGE_AUTO_MESSAGE')).toHaveLength(0);
    await runJob(SAM, key, day(1, '09:00'));
    const [m] = await sent(c.clientId, 'STAGE_AUTO_MESSAGE');
    expect(m).toMatchObject({ authorType: 'AUTO', text: 'Avtoxabar uz', channel: 'TELEGRAM' });
    const [f] = await firings(SAM);
    expect(f).toMatchObject({ status: 'DONE', dealId: c.dealId, messageId: m!.id });
  });

  it('24 soatdan eski taymer → EXPIRED; ruscha mijozga textRu', async () => {
    const r = await amRule({ delayHours: 1 });
    const old = await client(day(-3, '10:00'));
    await clientWrote(old, day(-2, '09:00'));
    await staffWrote(old, day(-2, '10:00'));
    const key = autoMessageDedupeKey(old.dealId, r.id, day(-2, '10:00'));
    await runJob(SAM, key, day(0, '11:05'));
    expect((await firings(SAM))[0]).toMatchObject({ status: 'SKIPPED', reason: 'EXPIRED' });

    const ru = await client(day(-1, '10:00'));
    await prisma.client.update({ where: { id: ru.clientId }, data: { locale: 'ru' } });
    await clientWrote(ru, day(0, '10:00'));
    await staffWrote(ru, day(0, '10:30'));
    await runJob(SAM, autoMessageDedupeKey(ru.dealId, r.id, day(0, '10:30')), day(0, '11:30'));
    const [m] = await sent(ru.clientId, 'STAGE_AUTO_MESSAGE');
    expect(m!.text).toBe('Автосообщение');
  });

  it("limit 1: ikkinchi taymer LIMIT_REACHED; bosqich o'zgarsa yangi bosqich qoidasi, hisob noldan", async () => {
    const r1 = await amRule({ delayHours: 1 });
    const r2 = await amRule({ stageId: stage2, delayHours: 2, textUz: 'Ikkinchi bosqich' });
    const c = await client(day(-1, '10:00'));
    await clientWrote(c, day(0, '09:00'));
    await staffWrote(c, day(0, '09:30'));
    await runJob(SAM, autoMessageDedupeKey(c.dealId, r1.id, day(0, '09:30')), day(0, '10:30'));
    expect(await sent(c.clientId, 'STAGE_AUTO_MESSAGE')).toHaveLength(1);

    await staffWrote(c, day(0, '11:00'));
    const k2 = autoMessageDedupeKey(c.dealId, r1.id, day(0, '11:00'));
    await runJob(SAM, k2, day(0, '12:00'));
    expect((await firings(SAM)).find((f) => f.dedupeKey === k2)).toMatchObject({
      status: 'SKIPPED',
      reason: 'LIMIT_REACHED',
    });

    // Bosqich o'zgardi → eski taymer SUPERSEDED, yangisi r2 bo'yicha.
    await staffWrote(c, day(0, '12:30'));
    const old = autoMessageDedupeKey(c.dealId, r1.id, day(0, '12:30'));
    fakeNow(day(0, '13:00'));
    await prisma.deal.update({
      where: { id: c.dealId },
      data: { stageId: stage2, stageChangedAt: day(0, '13:00') },
    });
    await dispatch('deal.stage_changed', {
      dealId: c.dealId,
      clientId: c.clientId,
      segment: 'RETAIL',
      from: stage1,
      to: stage2,
      toRole: null,
      actorType: 'USER',
      at: day(0, '13:00').toISOString(),
    });
    const k3 = autoMessageDedupeKey(c.dealId, r2.id, day(0, '13:00'));
    expect((await jobOf(SAM, k3))!.dueAt.getTime()).toBe(day(0, '15:00').getTime());
    await runJob(SAM, old, day(0, '13:30'));
    expect((await firings(SAM)).find((f) => f.dedupeKey === old)).toMatchObject({
      reason: 'SUPERSEDED',
    });
    await runJob(SAM, k3, day(0, '15:00'));
    const msgs = await sent(c.clientId, 'STAGE_AUTO_MESSAGE');
    expect(msgs.map((m) => m.text).sort()).toEqual(['Avtoxabar uz', 'Ikkinchi bosqich']);
  });

  it("Instagram'da mijoz 23 soatdan oldin yozgan → META_WINDOW; Telegram'da ketadi", async () => {
    const r = await amRule({ delayHours: 12 });
    const ig = await client(day(-2, '10:00'));
    const tgc = await client(day(-2, '10:00'));
    await clientWrote(ig, day(-1, '09:00'), { channel: 'INSTAGRAM' });
    await clientWrote(tgc, day(-1, '09:00'));
    await staffWrote(ig, day(-1, '10:00'));
    await staffWrote(tgc, day(-1, '10:00'));
    // Muddat 22:00 — oyna yopiq, ertasi 09:00 ga suriladi.
    for (const c of [ig, tgc]) {
      const k = autoMessageDedupeKey(c.dealId, r.id, day(-1, '10:00'));
      expect(await runJob(SAM, k, day(-1, '22:00'))).toEqual({ rescheduleAt: day(0, '09:00') });
      await runJob(SAM, k, day(0, '09:01'));
    }
    const f = await firings(SAM);
    expect(f.find((x) => x.clientId === ig.clientId)).toMatchObject({ reason: 'META_WINDOW' });
    expect(f.find((x) => x.clientId === tgc.clientId)).toMatchObject({
      status: 'DONE',
      reason: null,
    });
  });

  it('pauza, bloklangan, oxirgi xabari xato bilan ketgan, mijoz javob bergan → ketmaydi', async () => {
    const r = await amRule({ delayHours: 1 });
    const mk = async () => {
      const c = await client(day(-1, '10:00'));
      await clientWrote(c, day(0, '09:00'));
      await staffWrote(c, day(0, '09:30'));
      return c;
    };
    const paused = await mk();
    const blocked = await mk();
    const failed = await mk();
    const replied = await mk();
    await prisma.client.update({
      where: { id: paused.clientId },
      data: { pausedUntil: day(3, '10:00') },
    });
    await prisma.client.update({ where: { id: blocked.clientId }, data: { isBlocked: true } });
    await prisma.automationClientState.update({
      where: { clientId: failed.clientId },
      data: { lastMessageFailed: true },
    });
    await clientWrote(replied, day(0, '10:00'));
    for (const c of [paused, blocked, failed, replied]) {
      await runJob(SAM, autoMessageDedupeKey(c.dealId, r.id, day(0, '09:30')), day(0, '10:31'));
    }
    const reasons = Object.fromEntries((await firings(SAM)).map((f) => [f.clientId, f.reason]));
    expect(reasons[paused.clientId]).toBe('PAUSED');
    expect(reasons[blocked.clientId]).toBe('CLIENT_BLOCKED');
    expect(reasons[failed.clientId]).toBe('PROVIDER_REJECTED');
    expect(reasons[replied.clientId]).toBe('REPLIED');
    expect(await prisma.message.count({ where: { purpose: 'STAGE_AUTO_MESSAGE' } })).toBe(0);
  });

  it("WON: yopilish xabari faqat eng oxirgi murojaatga, faol murojaat bo'lmasa", async () => {
    const r = await amRule({ stageId: null, dealStatus: 'WON', delayHours: 1 });
    const c = await client(day(-1, '10:00'));
    await clientWrote(c, day(0, '09:00'));
    await staffWrote(c, day(0, '09:30'));
    fakeNow(day(0, '10:00'));
    await prisma.deal.update({
      where: { id: c.dealId },
      data: { status: 'WON', closedAt: day(0, '10:00') },
    });
    await dispatch('deal.closed', { dealId: c.dealId, clientId: c.clientId, status: 'WON' });
    const k = autoMessageDedupeKey(c.dealId, r.id, day(0, '10:00'));
    expect((await jobOf(SAM, k))!.dueAt.getTime()).toBe(day(0, '11:00').getTime());
    await runJob(SAM, k, day(0, '11:00'));
    expect(await sent(c.clientId, 'STAGE_AUTO_MESSAGE')).toHaveLength(1);
  });

  it("RECONCILE: yo'qolgan job'ni topadi va bir marta bajariladi; ikki worker parallel → bitta xabar", async () => {
    const r = await amRule({ delayHours: 1 });
    const c = await client(day(-1, '10:00'));
    await clientWrote(c, day(0, '09:00'));
    await staffWrote(c, day(0, '09:30'));
    const key = await onlyJob();
    await (await jobOf(SAM, key))!.job.remove();
    fakeNow(day(0, '11:00'));
    await runSweep(SAM, 'RECONCILE');
    const j = await jobOf(SAM, key);
    expect(j).not.toBeNull();
    expect(key).toBe(autoMessageDedupeKey(c.dealId, r.id, day(0, '09:30')));
    await Promise.all([
      processRuleJob(ruleDef(SAM), j!.data),
      processRuleJob(ruleDef(SAM), j!.data),
    ]);
    expect(await sent(c.clientId, 'STAGE_AUTO_MESSAGE')).toHaveLength(1);
    expect(await firings(SAM)).toHaveLength(1);
    await j!.job.remove();
    // Firing bor — RECONCILE qayta qo'ymaydi.
    await runSweep(SAM, 'RECONCILE');
    expect(await jobOf(SAM, key)).toBeNull();
  });

  it("qoida o'chiq → job qo'yilmaydi", async () => {
    await amRule({ enabled: false });
    const c = await client(day(-1, '10:00'));
    await clientWrote(c, day(0, '09:00'));
    await staffWrote(c, day(0, '09:30'));
    expect(await jobsOf(SAM)).toHaveLength(0);
  });
});

describe('night_autoreply (6.6.15)', () => {
  beforeEach(async () => {
    await setRule(NAR, { enabled: true, enabledAt: day(-30, '00:00') });
  });

  it('20:30 da, xodim 10 daqiqa oldin yozgan → 15 daqiqa kutadi; matn uz + ru, muallif AI', async () => {
    const other = await client(day(-1, '10:00'));
    const c = await client(day(-1, '10:00'));
    await staffWrote(other, day(0, '20:20'));
    const mid = await clientWrote(c, day(0, '20:30'));
    const key = `${c.clientId}.${mid}`;
    expect((await jobOf(NAR, key))!.dueAt.getTime()).toBe(day(0, '20:45').getTime());
    await runJob(NAR, key, day(0, '20:45'));
    const [m] = await sent(c.clientId, 'NIGHT_AUTOREPLY');
    expect(m).toMatchObject({ authorType: 'AI', channel: 'TELEGRAM' });
    expect(m!.text).toContain('Assalomu alaykum');
    expect(m!.text).toContain('Здравствуйте');
    expect(m!.text).toContain('09:00');
  });

  it("20:05 da xodim faol emas → 2 daqiqa; 23:00 da → 1 daqiqa; 14 soatda ikkinchisi yo'q", async () => {
    const a = await client(day(-1, '10:00'));
    const m1 = await clientWrote(a, day(0, '20:05'));
    expect((await jobOf(NAR, `${a.clientId}.${m1}`))!.dueAt.getTime()).toBe(
      day(0, '20:07').getTime(),
    );
    await runJob(NAR, `${a.clientId}.${m1}`, day(0, '20:07'));
    const m2 = await clientWrote(a, day(0, '23:00'));
    expect((await jobOf(NAR, `${a.clientId}.${m2}`))!.dueAt.getTime()).toBe(
      day(0, '23:01').getTime(),
    );
    await runJob(NAR, `${a.clientId}.${m2}`, day(0, '23:01'));
    expect(await sent(a.clientId, 'NIGHT_AUTOREPLY')).toHaveLength(1);
    expect((await firings(NAR)).map((f) => f.reason)).toEqual([null, 'COOLDOWN']);
  });

  it("xodim javob bergan → REPLIED; oyna yopilgan → EXPIRED; optom va Instagram izohiga job yo'q", async () => {
    const a = await client(day(-1, '10:00'));
    const b = await client(day(-1, '10:00'));
    const ma = await clientWrote(a, day(0, '23:00'));
    await staffWrote(a, plus(day(0, '23:00'), 30_000));
    await runJob(NAR, `${a.clientId}.${ma}`, day(0, '23:01'));
    const mb = await clientWrote(b, day(1, '08:58'));
    await runJob(NAR, `${b.clientId}.${mb}`, day(1, '09:00'));
    const reasons = Object.fromEntries((await firings(NAR)).map((f) => [f.clientId, f.reason]));
    expect(reasons[a.clientId]).toBe('REPLIED');
    expect(reasons[b.clientId]).toBe('EXPIRED');

    const wh = await client(day(-1, '10:00'), { segment: 'WHOLESALE' });
    await clientWrote(wh, day(1, '22:00'), { segment: 'WHOLESALE' });
    const ig = await client(day(-1, '10:00'));
    await clientWrote(ig, day(1, '22:00'), { channel: 'INSTAGRAM', kind: 'COMMENT' });
    const day1 = await client(day(-1, '10:00'));
    await clientWrote(day1, day(1, '12:00'));
    expect(await jobsOf(NAR)).toHaveLength(0);
  });

  it('spam murojaatli mijozga avtojavob ketmaydi (6.5.1-3, tekshiruv)', async () => {
    const a = await client(day(-1, '10:00'));
    await prisma.deal.update({ where: { id: a.dealId }, data: { status: 'SPAM' } });
    const m = await clientWrote(a, day(0, '23:00'));
    await runJob(NAR, `${a.clientId}.${m}`, day(0, '23:01'));
    expect(await sent(a.clientId, 'NIGHT_AUTOREPLY')).toHaveLength(0);
    expect((await firings(NAR)).map((f) => f.reason)).toEqual(['DEAL_NOT_OPEN']);
  });

  it('ikki job parallel (bir mijoz, ikki xabar) → bitta avtojavob', async () => {
    const a = await client(day(-1, '10:00'));
    const m1 = await clientWrote(a, day(0, '23:00'));
    const m2 = await clientWrote(a, day(0, '23:00'));
    fakeNow(day(0, '23:02'));
    const j1 = await jobOf(NAR, `${a.clientId}.${m1}`);
    const j2 = await jobOf(NAR, `${a.clientId}.${m2}`);
    await Promise.all([
      processRuleJob(ruleDef(NAR), j1!.data),
      processRuleJob(ruleDef(NAR), j2!.data),
    ]);
    expect(await sent(a.clientId, 'NIGHT_AUTOREPLY')).toHaveLength(1);
    expect((await firings(NAR)).map((f) => f.status).sort()).toEqual(['DONE', 'SKIPPED']);
  });
});
