import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '@azauto/shared';
import { actorFor } from '../../../test/actor.js';
import {
  inbound,
  nextExternalId,
  seedConv,
  sendAs,
  sleep,
  waitStatus,
} from '../../../test/conv.js';
import { createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import { clientWithDeal, inMinutes, startTaskTestWorkers, task } from '../../../test/tasks.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import {
  defaultShiftProvider,
  registerShiftProvider,
  resetShiftProvider,
} from '../../lib/shift.js';
import { saveDistribution } from '../distribution/distribution.service.js';
import {
  getClientTaskState,
  upsertAutoTask,
  closeAutoTask,
  updateTaskMeta,
} from './auto.service.js';
import { completeTask } from './tasks.service.js';
import { resolveAutoTaskOwner } from './owner.js';
import { runAutoMaintenance } from './reactions.js';

/** 3-modul: avtomatik vazifalar (3.12, 3.13, 3.28 «Avtomatik vazifalar»). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startTaskTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedConv();
  resetShiftProvider();
});

const auto = (clientId: string, kind: string, dueAt: Date, extra: Record<string, unknown> = {}) =>
  upsertAutoTask({
    clientId,
    kind,
    dueAt,
    line: {
      code: `task.auto.${kind}`,
      ...(extra.params ? { params: extra.params as Record<string, unknown> } : {}),
    },
    actorType: 'SYSTEM',
    ...extra,
  });

describe('slot (3.12.2)', () => {
  it('AWAITING_REPLY, keyin CALL_MISSED → bitta vazifa, closeOnlyByCall, autoKind CALL_MISSED, ikkala qator, erta muddat', async () => {
    const op = await createUser();
    const c = await clientWithDeal({ ownerId: op.id });
    const a = await auto(c.clientId, 'AWAITING_REPLY', inMinutes(30));
    expect(a.action).toBe('CREATED');
    const b = await auto(c.clientId, 'CALL_MISSED', inMinutes(60));
    expect(b.action).toBe('MERGED');
    expect(b.task!.id).toBe(a.task!.id);
    const t = await task(a.task!.id);
    expect(t).toMatchObject({
      closeOnlyByCall: true,
      autoKind: 'CALL_MISSED',
      penaltyEligible: true,
      isAutoSlot: true,
      ownerId: op.id,
    });
    expect(t.dueAt.toISOString()).toBe(a.task!.dueAt.toISOString());
    expect((t.autoLines as Array<{ code: string }>).map((l) => l.code)).toEqual([
      'task.auto.AWAITING_REPLY',
      'task.auto.CALL_MISSED',
    ]);
    expect(await prisma.task.count({ where: { clientId: c.clientId, status: 'OPEN' } })).toBe(1);
  });

  it('parallel 10 ta upsertAutoTask bir mijozga → bitta ochiq slot vazifa', async () => {
    const op = await createUser();
    const c = await clientWithDeal({ ownerId: op.id });
    const kinds = ['AWAITING_REPLY', 'SILENCE_1', 'PHONE_GIVEN', 'FORM_SIGNAL', 'CALL_MISSED'];
    const res = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        auto(c.clientId, kinds[i % kinds.length]!, inMinutes(5 + i)),
      ),
    );
    expect(res.filter((r) => r.action === 'CREATED')).toHaveLength(1);
    expect(res.filter((r) => r.action === 'MERGED')).toHaveLength(9);
    expect(
      await prisma.task.count({
        where: { clientId: c.clientId, status: 'OPEN', isAutoSlot: true },
      }),
    ).toBe(1);
  });

  it("bir dedupeKey: vazifa qo'lda bajarilgach qayta chaqiruv SKIPPED DEDUP", async () => {
    const op = await createUser();
    const c = await clientWithDeal({ ownerId: op.id });
    const r = await auto(c.clientId, 'AWAITING_REPLY', inMinutes(5), { dedupeKey: 'msg-1' });
    const t = await task(r.task!.id);
    await completeTask(actorFor(op), t.id, { result: 'TALKED', version: t.version });
    const again = await auto(c.clientId, 'AWAITING_REPLY', inMinutes(5), { dedupeKey: 'msg-1' });
    expect(again).toMatchObject({ action: 'SKIPPED', skipReason: 'DEDUP', task: null });
    const other = await auto(c.clientId, 'AWAITING_REPLY', inMinutes(5), { dedupeKey: 'msg-2' });
    expect(other.action).toBe('CREATED');
  });

  it("onlyIf shartlari, bloklangan va «Yashirin raqamlar» mijozga avtomatik vazifa qo'yilmaydi", async () => {
    const op = await createUser();
    const c = await clientWithDeal({ ownerId: op.id });
    await createTaskManual(op, c.clientId);
    expect(
      await auto(c.clientId, 'SILENCE_1', inMinutes(5), { onlyIf: { noOpenTask: true } }),
    ).toMatchObject({
      skipReason: 'HAS_OPEN_TASK',
    });
    expect(
      await auto(c.clientId, 'SILENCE_1', inMinutes(5), { onlyIf: { noFutureManualTask: true } }),
    ).toMatchObject({ skipReason: 'HAS_FUTURE_MANUAL_TASK' });
    const blocked = await clientWithDeal({ ownerId: op.id });
    await prisma.client.update({ where: { id: blocked.clientId }, data: { isBlocked: true } });
    expect(await auto(blocked.clientId, 'AWAITING_REPLY', inMinutes(5))).toMatchObject({
      action: 'SKIPPED',
      skipReason: 'CLIENT_BLOCKED',
    });
    const hidden = await clientWithDeal({ ownerId: op.id });
    await prisma.client.update({
      where: { id: hidden.clientId },
      data: { isHiddenNumberBucket: true },
    });
    expect(await auto(hidden.clientId, 'CALL_MISSED', inMinutes(5))).toMatchObject({
      skipReason: 'HIDDEN_BUCKET',
    });
    expect(
      await prisma.task.count({ where: { clientId: { in: [blocked.clientId, hidden.clientId] } } }),
    ).toBe(0);
    await expect(auto(c.clientId, 'NO_SUCH_KIND', inMinutes(5))).rejects.toThrow(/ro'yxatda yo'q/);
  });

  it("PURCHASE_REMINDER slotga kirmaydi, xodim yozganda ham, 30 kun o'tganda ham yopilmaydi", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound({ text: 'Salom' });
    const clientId = a.clientId!;
    await prisma.client.update({ where: { id: clientId }, data: { ownerId: op.userId } });
    const slot = await auto(clientId, 'AWAITING_REPLY', inMinutes(5));
    const rem = await auto(clientId, 'PURCHASE_REMINDER', inMinutes(200 * 24 * 60), {
      meta: { categoryIds: ['c1'] },
    });
    expect(rem.action).toBe('CREATED');
    expect(rem.task).toMatchObject({ isAutoSlot: false, type: 'POST_PURCHASE' });
    expect(rem.task!.id).not.toBe(slot.task!.id);
    expect((rem.task!.meta as { categoryIds: string[] }).categoryIds).toEqual(['c1']);
    await sleep(5);
    const sent = await sendAs(op.accessToken, clientId);
    await waitStatus(sent.body.messages[0].id, 'SENT');
    await waitFor(async () => (await task(slot.task!.id)).status === 'DONE', 8000);
    expect(await task(rem.task!.id)).toMatchObject({ status: 'OPEN' });
    // 31 kun yozishmasiz: soatlik ish.
    await prisma.client.update({
      where: { id: clientId },
      data: { lastMessageAt: new Date(Date.now() - 31 * 86_400_000) },
    });
    const r = await runAutoMaintenance();
    expect(r.inactive).toBe(0);
    expect((await task(rem.task!.id)).status).toBe('OPEN');
  });

  it('31 kun yozishmasiz mijozning avtomatik vazifasi soatlik ishda CANCELLED CLIENT_INACTIVE', async () => {
    const op = await createUser();
    const old = await clientWithDeal({ ownerId: op.id });
    const fresh = await clientWithDeal({ ownerId: op.id });
    await prisma.client.update({
      where: { id: old.clientId },
      data: { lastMessageAt: new Date(Date.now() - 31 * 86_400_000) },
    });
    await prisma.client.update({
      where: { id: fresh.clientId },
      data: { lastMessageAt: new Date() },
    });
    const a = await auto(old.clientId, 'SILENCE_2', inMinutes(5));
    const b = await auto(fresh.clientId, 'SILENCE_2', inMinutes(5));
    const m = await createTaskManual(op, old.clientId);
    const r = await runAutoMaintenance();
    expect(r.inactive).toBe(1);
    expect(await task(a.task!.id)).toMatchObject({
      status: 'CANCELLED',
      closeReason: 'CLIENT_INACTIVE',
    });
    expect((await task(b.task!.id)).status).toBe('OPEN');
    expect((await task(m.id)).status).toBe('OPEN');
    // Shikoyat asosiy vazifa turiga kirmaydi: avtomatik yopilgach asosiy vazifa yo'q.
    expect(
      (await prisma.deal.findUniqueOrThrow({ where: { id: old.dealId } })).primaryTaskId,
    ).toBeNull();
  });
});

async function createTaskManual(op: { id: string; role: Role }, clientId: string) {
  const { createTask } = await import('./tasks.service.js');
  return (
    await createTask({ clientId, type: 'COMPLAINT', dueAt: inMinutes(24 * 60) }, actorFor(op))
  ).task;
}

describe('avto-yopish (3.13.1)', () => {
  it("xodim xabari AWAITING_REPLY ni DONE STAFF_CONTACTED qiladi, CALL_MISSED ni yopmaydi; talkSec > 0 qo'ng'iroq yopadi", async () => {
    const op = await createAndLogin('OPERATOR');
    const a = await inbound({ text: 'Narxi?' });
    const other = await inbound({ text: 'Salom' });
    for (const id of [a.clientId!, other.clientId!]) {
      await prisma.client.update({ where: { id }, data: { ownerId: op.userId } });
    }
    const aw = await auto(a.clientId!, 'AWAITING_REPLY', inMinutes(5));
    const cm = await auto(other.clientId!, 'CALL_MISSED', inMinutes(5));
    await sleep(5);
    for (const id of [a.clientId!, other.clientId!]) {
      const r = await sendAs(op.accessToken, id);
      await waitStatus(r.body.messages[0].id, 'SENT');
    }
    await waitFor(async () => (await task(aw.task!.id)).status === 'DONE', 8000);
    const done = await task(aw.task!.id);
    expect(done).toMatchObject({
      closedByType: 'SYSTEM',
      closedById: op.userId,
      closeReason: 'STAFF_CONTACTED',
    });
    await sleep(300);
    expect((await task(cm.task!.id)).status).toBe('OPEN');
    const callAt = new Date();
    await domainEvents.emit('call.completed', {
      callId: 'call-1',
      clientId: other.clientId!,
      segment: 'RETAIL',
      userId: op.userId,
      direction: 'OUT',
      result: 'ANSWERED',
      talkSec: 42,
      startedAt: callAt.toISOString(),
      endedAt: callAt.toISOString(),
    });
    await waitFor(async () => (await task(cm.task!.id)).status === 'DONE', 8000);
    const c2 = await task(cm.task!.id);
    expect(c2).toMatchObject({ closeReason: 'CALL_TALKED', closedById: op.userId });
    expect(c2.completedAt?.toISOString()).toBe(callAt.toISOString());
  });

  it("EXTERNAL (xodim o'z telefonidan) ham yopadi; AUTO, AI, SYSTEM yopmaydi; vazifadan oldingi xabar yopmaydi", async () => {
    const ext = nextExternalId();
    const a = await inbound({ text: 'Salom', from: { externalId: ext, displayName: 'Ali' } });
    const clientId = a.clientId!;
    const op = await createUser();
    await prisma.client.update({ where: { id: clientId }, data: { ownerId: op.id } });
    const t = await auto(clientId, 'AWAITING_REPLY', inMinutes(5));
    const before = new Date(Date.now() - 60_000);
    const base = {
      clientId,
      dealId: null,
      segment: 'RETAIL' as const,
      channel: null,
      accountId: null,
    };
    for (const authorType of ['AUTO', 'AI', 'SYSTEM'] as const) {
      await domainEvents.emit('message.sent', {
        ...base,
        messageId: `m-${authorType}`,
        authorType,
        at: new Date().toISOString(),
      });
    }
    await domainEvents.emit('message.sent', {
      ...base,
      messageId: 'm-old',
      authorType: 'USER',
      userId: op.id,
      at: before.toISOString(),
    });
    await sleep(600);
    expect((await task(t.task!.id)).status).toBe('OPEN');
    await sleep(5);
    await inbound({ text: 'Telefondan javob', echo: true, from: { externalId: ext } });
    await waitFor(async () => (await task(t.task!.id)).status === 'DONE', 8000);
    expect(await task(t.task!.id)).toMatchObject({
      closeReason: 'STAFF_CONTACTED',
      closedById: null,
    });
  });
});

describe('egasi va boshqa servislar (3.12.4, 3.12.5)', () => {
  it("resolveAutoTaskOwner: mas'ul → taqsimotdan smenadagisi → birinchi a'zo → admin → NO_OWNER", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const c = await clientWithDeal({ ownerId: null });
    // Segmentda xodim yo'q — `notifications.allClients` egasi.
    expect(await resolveAutoTaskOwner({ id: c.clientId, segment: 'RETAIL' })).toBe(admin.id);
    const op1 = await createUser();
    const op2 = await createUser();
    const members = [op1.id, op2.id].sort();
    registerShiftProvider({
      ...defaultShiftProvider,
      filterOnShift: (ids: string[]) => Promise.resolve(ids.filter((i) => i === members[1])),
    });
    expect(await resolveAutoTaskOwner({ id: c.clientId, segment: 'RETAIL' })).toBe(members[1]);
    registerShiftProvider({ ...defaultShiftProvider, filterOnShift: () => Promise.resolve([]) });
    expect(await resolveAutoTaskOwner({ id: c.clientId, segment: 'RETAIL' })).toBe(members[0]);
    expect(await resolveAutoTaskOwner({ id: c.clientId, segment: 'WHOLESALE' })).toBe(admin.id);
    expect(await resolveAutoTaskOwner({ id: c.clientId, segment: 'RETAIL', ownerId: op2.id })).toBe(
      op2.id,
    );
    // Hech kim yo'q: `SKIPPED NO_OWNER`.
    await saveDistribution(actorFor(admin, 'RETAIL'), {
      mode: 'ROUND_ROBIN',
      members: [
        { userId: op1.id, receivesLeads: false },
        { userId: op2.id, receivesLeads: false },
      ],
    });
    await prisma.user.update({ where: { id: admin.id }, data: { isActive: false } });
    expect(await auto(c.clientId, 'AWAITING_REPLY', inMinutes(5))).toMatchObject({
      action: 'SKIPPED',
      skipReason: 'NO_OWNER',
    });
  });

  it('closeAutoTask, getClientTaskState, updateTaskMeta', async () => {
    const op = await createUser();
    const c = await clientWithDeal({ ownerId: op.id });
    const s = await auto(c.clientId, 'CHAIN_STEP', inMinutes(5), { closeOnlyByCall: true });
    expect(s.task).toMatchObject({ isRecontact: true, closeOnlyByCall: true });
    await updateTaskMeta(s.task!.id, { step: 1 });
    await updateTaskMeta(s.task!.id, { sms: true });
    expect((await task(s.task!.id)).meta).toEqual({ step: 1, sms: true });
    let st = await getClientTaskState(c.clientId);
    expect(st).toMatchObject({ hasOpenTask: true, hasFutureManualTask: false, contactTask: null });
    expect(st.autoSlotTask?.id).toBe(s.task!.id);
    expect(
      await closeAutoTask({ clientId: c.clientId, kind: 'CHAIN_STEP' }, 'CHAIN_NEXT_STEP'),
    ).toEqual({
      closed: 1,
    });
    expect(await task(s.task!.id)).toMatchObject({
      status: 'CANCELLED',
      closeReason: 'CHAIN_NEXT_STEP',
    });
    st = await getClientTaskState(c.clientId);
    expect(st.hasOpenTask).toBe(false);
  });
});
