import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { seedConv } from '../../../test/conv.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import {
  clientWithDeal,
  inMinutes,
  manualTask,
  startTaskTestWorkers,
  task,
} from '../../../test/tasks.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { createProductRequest } from '../clients/requests.service.js';
import { getPenaltyTaskCandidates, upsertAutoTask } from './auto.service.js';

/** 3-modul: vazifa qo'yish, tahrirlash, bajarish, ommaviy vazifa, asosiy vazifa (3.7–3.11, 3.28). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startTaskTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedConv();
});

const post = (token: string, body: Record<string, unknown>) =>
  api().post('/api/v1/tasks').set(bearer(token)).send(body);

describe('Keyingi aloqa va pauza (3.7.3)', () => {
  it("ochiq murojaatga ikkinchi FOLLOW_UP yangi qator ochmaydi, pauza dueAt ga o'zgaradi", async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const d1 = inMinutes(60);
    const r1 = await post(op.accessToken, { clientId: c.clientId, type: 'FOLLOW_UP', dueAt: d1 });
    expect(r1.status).toBe(201);
    expect(r1.body.action).toBe('CREATED');
    expect(r1.body.task.dealId).toBe(c.dealId);
    const d2 = inMinutes(120);
    const r2 = await post(op.accessToken, {
      clientId: c.clientId,
      type: 'FOLLOW_UP',
      dueAt: d2,
      text: 'Qayta',
    });
    expect(r2.status).toBe(200);
    expect(r2.body.action).toBe('UPDATED');
    expect(r2.body.task.id).toBe(r1.body.task.id);
    expect(await prisma.task.count({ where: { clientId: c.clientId } })).toBe(1);
    const client = await prisma.client.findUniqueOrThrow({ where: { id: c.clientId } });
    expect(client.pausedUntil?.toISOString()).toBe(d2.toISOString());
    const deal = await prisma.deal.findUniqueOrThrow({ where: { id: c.dealId } });
    expect(deal.primaryTaskId).toBe(r1.body.task.id);
    expect(deal.primaryTaskDueAt?.toISOString()).toBe(d2.toISOString());
    const hist = await prisma.clientEvent.findMany({
      where: { clientId: c.clientId, type: 'task.due_set' },
      orderBy: { createdAt: 'asc' },
    });
    expect(hist.map((h) => (h.data as { from: string | null }).from)).toEqual([
      null,
      d1.toISOString(),
    ]);
  });

  it('parallel 10 ta POST /tasks (FOLLOW_UP, bir murojaat) → bitta ochiq aloqa vazifasi', async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const res = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        post(op.accessToken, { clientId: c.clientId, type: 'FOLLOW_UP', dueAt: inMinutes(10 + i) }),
      ),
    );
    expect(res.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(res.filter((r) => r.status === 201)).toHaveLength(1);
    expect(
      await prisma.task.count({ where: { dealId: c.dealId, status: 'OPEN', type: 'FOLLOW_UP' } }),
    ).toBe(1);
  });

  it('CHECK_AND_REPLY → FOLLOW_UP tahriri eski FOLLOW_UP ni CANCELLED DUPLICATE qiladi', async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const fu = (
      await post(op.accessToken, { clientId: c.clientId, type: 'FOLLOW_UP', dueAt: inMinutes(60) })
    ).body.task;
    const chk = (
      await post(op.accessToken, {
        clientId: c.clientId,
        type: 'CHECK_AND_REPLY',
        dueAt: inMinutes(30),
      })
    ).body.task;
    expect(chk.id).not.toBe(fu.id);
    const res = await api()
      .patch(`/api/v1/tasks/${chk.id}`)
      .set(bearer(op.accessToken))
      .send({ type: 'FOLLOW_UP', version: chk.version });
    expect(res.status).toBe(200);
    expect(res.body.type).toBe('FOLLOW_UP');
    const old = await task(fu.id);
    expect(old.status).toBe('CANCELLED');
    expect(old.closeReason).toBe('DUPLICATE');
  });

  it("FOLLOW_UP_AUTO qo'lda qo'yilgan aloqa vazifasini o'zgartirmaydi (SKIPPED MANUAL_WINS)", async () => {
    const op = await createUser();
    const c = await clientWithDeal({ ownerId: op.id });
    const manual = await manualTask(actorFor(op), c.clientId, 'FOLLOW_UP', inMinutes(300));
    const r = await upsertAutoTask({
      clientId: c.clientId,
      kind: 'FOLLOW_UP_AUTO',
      dueAt: inMinutes(5),
      line: { code: 'task.auto.followUp' },
      actorType: 'SYSTEM',
    });
    expect(r).toMatchObject({ action: 'SKIPPED', skipReason: 'MANUAL_WINS' });
    expect((await task(manual.id)).dueAt.toISOString()).toBe(manual.dueAt.toISOString());
  });

  it("murojaati yo'q mijozga FOLLOW_UP oddiy vazifa, pauza qo'yilmaydi", async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    await prisma.deal.update({ where: { id: c.dealId }, data: { status: 'LOST' } });
    const r = await post(op.accessToken, {
      clientId: c.clientId,
      type: 'FOLLOW_UP',
      dueAt: inMinutes(60),
    });
    expect(r.status).toBe(201);
    expect(r.body.task.dealId).toBeNull();
    const client = await prisma.client.findUniqueOrThrow({ where: { id: c.clientId } });
    expect(client.pausedUntil).toBeNull();
  });

  it('yopiq murojaatga aniq dealId bilan ikkinchi FOLLOW_UP → 500 emas: eskisi «takror» deb yopiladi', async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    await prisma.deal.update({ where: { id: c.dealId }, data: { status: 'LOST' } });
    const body = { clientId: c.clientId, dealId: c.dealId, type: 'FOLLOW_UP' };
    const r1 = await post(op.accessToken, { ...body, dueAt: inMinutes(60) });
    expect(r1.status).toBe(201);
    const r2 = await post(op.accessToken, { ...body, dueAt: inMinutes(120) });
    expect(r2.status).toBe(201);
    expect(await task(r1.body.task.id)).toMatchObject({
      status: 'CANCELLED',
      closeReason: 'DUPLICATE',
    });
    expect(await task(r2.body.task.id)).toMatchObject({ status: 'OPEN', dealId: c.dealId });
    // Boshqa turdagi ochiq vazifani aloqa turiga almashtirish ham shu qoidaga tushadi.
    const other = await post(op.accessToken, { ...body, type: 'COMPLAINT', dueAt: inMinutes(30) });
    expect(other.status).toBe(201);
    const patched = await api()
      .patch(`/api/v1/tasks/${other.body.task.id}`)
      .set(bearer(op.accessToken))
      .send({ type: 'FOLLOW_UP', version: other.body.task.version });
    expect(patched.status).toBe(200);
    expect((await task(r2.body.task.id)).status).toBe('CANCELLED');
    const client = await prisma.client.findUniqueOrThrow({ where: { id: c.clientId } });
    expect(client.pausedUntil).toBeNull();
  });

  it("operator boshqa xodim mijoziga vazifa qo'ya olmaydi (403 TASK_CLIENT_FORBIDDEN)", async () => {
    const op = await createAndLogin('OPERATOR');
    const other = await createUser();
    const c = await clientWithDeal({ ownerId: other.id });
    const r = await post(op.accessToken, {
      clientId: c.clientId,
      type: 'COMPLAINT',
      dueAt: inMinutes(5),
    });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('TASK_CLIENT_FORBIDDEN');
    // Mas'ulsiz mijozga — mumkin; egasi berilmasa — o'zi.
    const free = await clientWithDeal({ ownerId: null });
    const ok = await post(op.accessToken, {
      clientId: free.clientId,
      type: 'COMPLAINT',
      dueAt: inMinutes(5),
    });
    expect(ok.status).toBe(201);
  });

  it('egasi va murojaat tekshiruvi: optom xodim → 400 TASK_OWNER_INVALID, begona murojaat → 400', async () => {
    const admin = await createAndLogin('ADMIN');
    const wm = await createUser({ role: 'WHOLESALE_MANAGER' });
    const c = await clientWithDeal({ ownerId: null });
    const other = await clientWithDeal({ ownerId: null });
    const bad = await post(admin.accessToken, {
      clientId: c.clientId,
      type: 'COMPLAINT',
      dueAt: inMinutes(5),
      ownerId: wm.id,
    });
    expect(bad.body.error.code).toBe('TASK_OWNER_INVALID');
    const badDeal = await post(admin.accessToken, {
      clientId: c.clientId,
      type: 'COMPLAINT',
      dueAt: inMinutes(5),
      dealId: other.dealId,
    });
    expect(badDeal.body.error.code).toBe('TASK_DEAL_INVALID');
    const gone = await post(admin.accessToken, {
      clientId: '0193b000-0000-7000-8000-000000000000',
      type: 'COMPLAINT',
      dueAt: inMinutes(5),
    });
    expect(gone.status).toBe(404);
    expect(gone.body.error.code).toBe('CLIENT_NOT_FOUND');
  });

  it('operator boshqaning vazifasini tahrirlay olmaydi (403), admin esa egasini almashtiradi', async () => {
    const op = await createAndLogin('OPERATOR');
    const op2 = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const c = await clientWithDeal({ ownerId: op.userId });
    const t = (
      await post(op.accessToken, { clientId: c.clientId, type: 'COMPLAINT', dueAt: inMinutes(5) })
    ).body.task;
    const r = await api()
      .patch(`/api/v1/tasks/${t.id}`)
      .set(bearer(op2.accessToken))
      .send({ dueAt: inMinutes(9), version: t.version });
    expect(r.status).toBe(403);
    expect((await api().get(`/api/v1/tasks/${t.id}`).set(bearer(op2.accessToken))).status).toBe(
      404,
    );
    const a = await api()
      .patch(`/api/v1/tasks/${t.id}`)
      .set(bearer(admin.accessToken))
      .send({ ownerId: op2.userId, version: t.version });
    expect(a.status).toBe(200);
    expect(a.body.owner).toEqual({ id: op2.userId, name: expect.any(String) });
  });
});

describe('Natija (3.8)', () => {
  it('bajarish completedAt, closedById, natijani yozadi va task.completed chiqadi', async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const t = (
      await post(op.accessToken, {
        clientId: c.clientId,
        type: 'CHECK_AND_REPLY',
        dueAt: inMinutes(5),
      })
    ).body.task;
    const events: unknown[] = [];
    const off = domainEvents.on('task.completed', (p) => void events.push(p));
    try {
      const r = await api()
        .post(`/api/v1/tasks/${t.id}/complete`)
        .set(bearer(op.accessToken))
        .send({ result: 'TALKED', comment: 'Gaplashdik', version: t.version });
      expect(r.status).toBe(200);
      expect(r.body.nextTask).toBeNull();
      const done = await task(t.id);
      expect(done).toMatchObject({
        status: 'DONE',
        result: 'TALKED',
        resultComment: 'Gaplashdik',
        closedByType: 'USER',
        closedById: op.userId,
        closeReason: null,
      });
      expect(done.completedAt).toBeInstanceOf(Date);
      expect(events).toEqual([
        expect.objectContaining({ taskId: t.id, result: 'TALKED', closedByType: 'USER' }),
      ]);
    } finally {
      off();
    }
    // 2-modul chatga ichki izoh yozadi (async tinglovchi).
    await waitFor(
      async () =>
        (await prisma.message.count({ where: { clientId: c.clientId, type: 'NOTE' } })) > 0,
    );
    const deal = await prisma.deal.findUniqueOrThrow({ where: { id: c.dealId } });
    expect(deal.primaryTaskId).toBeNull();
  });

  it('nextDueAt: aloqa vazifasi → yangi FOLLOW_UP va pauza; COMPLAINT → yangi COMPLAINT', async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const fu = (
      await post(op.accessToken, { clientId: c.clientId, type: 'REPLY', dueAt: inMinutes(5) })
    ).body.task;
    const next = inMinutes(24 * 60);
    const r = await api()
      .post(`/api/v1/tasks/${fu.id}/complete`)
      .set(bearer(op.accessToken))
      .send({ result: 'WILL_CONTACT_LATER', nextDueAt: next, version: fu.version });
    expect(r.body.nextTask).toMatchObject({ type: 'FOLLOW_UP', origin: 'MANUAL' });
    expect(r.body.nextTask.id).not.toBe(fu.id);
    const client = await prisma.client.findUniqueOrThrow({ where: { id: c.clientId } });
    expect(client.pausedUntil?.toISOString()).toBe(next.toISOString());

    const cmp = (
      await post(op.accessToken, {
        clientId: c.clientId,
        type: 'COMPLAINT',
        text: 'Shikoyat',
        dueAt: inMinutes(5),
      })
    ).body.task;
    const r2 = await api()
      .post(`/api/v1/tasks/${cmp.id}/complete`)
      .set(bearer(op.accessToken))
      .send({ result: 'RESOLVED', nextDueAt: next, version: cmp.version });
    expect(r2.body.nextTask).toMatchObject({
      type: 'COMPLAINT',
      text: 'Shikoyat',
      dealId: c.dealId,
    });
  });

  it("FIND_PRODUCT bajarilsa PENDING so'rovlar FOUND, waitingForProduct = false", async () => {
    const op = await createUser();
    const c = await clientWithDeal({ ownerId: op.id });
    const actor = actorFor(op);
    await createProductRequest(c.clientId, { text: 'Old fara' }, actor);
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: c.clientId } })).waitingForProduct,
    ).toBe(true);
    const t = await manualTask(actor, c.clientId, 'FIND_PRODUCT', inMinutes(5));
    const { completeTask } = await import('./tasks.service.js');
    await completeTask(actor, t.id, { result: 'RESOLVED', version: t.version });
    const reqs = await prisma.productRequest.findMany({ where: { clientId: c.clientId } });
    expect(reqs.map((r) => [r.status, r.resolution])).toEqual([['RESOLVED', 'FOUND']]);
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: c.clientId } })).waitingForProduct,
    ).toBe(false);
  });

  it('eski version → 409 CONFLICT; bajarilganini qayta bajarish → 409 TASK_NOT_OPEN', async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const t = (
      await post(op.accessToken, { clientId: c.clientId, type: 'COMPLAINT', dueAt: inMinutes(5) })
    ).body.task;
    await api()
      .patch(`/api/v1/tasks/${t.id}`)
      .set(bearer(op.accessToken))
      .send({ text: 'yangi', version: t.version });
    const stale = await api()
      .post(`/api/v1/tasks/${t.id}/complete`)
      .set(bearer(op.accessToken))
      .send({ result: 'TALKED', version: t.version });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    const ok = await api()
      .post(`/api/v1/tasks/${t.id}/complete`)
      .set(bearer(op.accessToken))
      .send({ result: 'TALKED', version: t.version + 1 });
    expect(ok.status).toBe(200);
    const again = await api()
      .post(`/api/v1/tasks/${t.id}/complete`)
      .set(bearer(op.accessToken))
      .send({ result: 'TALKED', version: ok.body.task.version });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('TASK_NOT_OPEN');
  });
});

describe('Ommaviy vazifa (3.9)', () => {
  it("ochiq murojaatga FOLLOW_UP + pauza; o'tkazilganlar sababi bilan; audit", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createUser();
    const a = await clientWithDeal({ ownerId: op.id });
    const b = await clientWithDeal({ ownerId: null });
    const closed = await clientWithDeal({ ownerId: null });
    await prisma.deal.update({ where: { id: closed.dealId }, data: { status: 'LOST' } });
    const wh = await clientWithDeal({ ownerId: null, segment: 'WHOLESALE' });
    const ghost = '0193b000-0000-7000-8000-000000000001';
    await manualTask(actorFor(op), a.clientId, 'FOLLOW_UP', inMinutes(30));
    const due = inMinutes(48 * 60);
    const op403 = await createAndLogin('OPERATOR');
    const denied = await api()
      .post('/api/v1/tasks/bulk')
      .set(bearer(op403.accessToken))
      .send({ clientIds: [a.clientId], text: 'x', dueAt: due });
    expect(denied.status).toBe(403);
    const r = await api()
      .post('/api/v1/tasks/bulk')
      .set(bearer(admin.accessToken))
      .send({
        clientIds: [a.clientId, b.clientId, closed.clientId, wh.clientId, ghost],
        text: 'Aksiya haqida aytish',
        dueAt: due,
      });
    expect(r.status).toBe(200);
    expect(r.body.created).toBe(1);
    expect(r.body.updated).toBe(1);
    expect(r.body.skipped).toEqual(
      expect.arrayContaining([
        { clientId: closed.clientId, reason: 'NO_OPEN_DEAL' },
        { clientId: wh.clientId, reason: 'OTHER_SEGMENT' },
        { clientId: ghost, reason: 'NOT_FOUND' },
      ]),
    );
    const tb = await prisma.task.findFirstOrThrow({ where: { clientId: b.clientId } });
    expect(tb).toMatchObject({
      ownerId: admin.userId,
      type: 'FOLLOW_UP',
      text: 'Aksiya haqida aytish',
    });
    const ta = await prisma.task.findFirstOrThrow({
      where: { clientId: a.clientId, status: 'OPEN' },
    });
    expect(ta.ownerId).toBe(op.id);
    expect(ta.dueAt.toISOString()).toBe(due.toISOString());
    expect(
      (
        await prisma.client.findUniqueOrThrow({ where: { id: b.clientId } })
      ).pausedUntil?.toISOString(),
    ).toBe(due.toISOString());
    expect(await prisma.auditLog.count({ where: { action: 'task.bulk_create' } })).toBe(1);
  });
});

describe('Asosiy vazifa (3.11)', () => {
  it('FOLLOW_UP (ertaga) + avtomatik CHECK_AND_REPLY (hozir): asosiy — avtomatik; yopilsa FOLLOW_UP; hammasi yopilsa null', async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const fu = (
      await post(op.accessToken, {
        clientId: c.clientId,
        type: 'FOLLOW_UP',
        dueAt: inMinutes(24 * 60),
      })
    ).body.task;
    const auto = await upsertAutoTask({
      clientId: c.clientId,
      kind: 'AWAITING_REPLY',
      dueAt: inMinutes(1),
      line: { code: 'task.auto.awaitingReply' },
      actorType: 'SYSTEM',
    });
    const deal = () => prisma.deal.findUniqueOrThrow({ where: { id: c.dealId } });
    expect((await deal()).primaryTaskId).toBe(auto.task!.id);
    const t = await task(auto.task!.id);
    await api()
      .post(`/api/v1/tasks/${t.id}/complete`)
      .set(bearer(op.accessToken))
      .send({ result: 'TALKED', version: t.version });
    expect((await deal()).primaryTaskId).toBe(fu.id);
    await api()
      .post(`/api/v1/tasks/${fu.id}/complete`)
      .set(bearer(op.accessToken))
      .send({ result: 'TALKED', version: fu.version });
    expect((await deal()).primaryTaskId).toBeNull();
    const board = await api().get('/api/v1/deals/board?noTask=true').set(bearer(op.accessToken));
    expect(board.status).toBe(200);
    expect(board.body.noTaskCount).toBe(1);
    const ids = (board.body.stages as Array<{ items: Array<{ dealId: string }> }>).flatMap((st) =>
      st.items.map((i) => i.dealId),
    );
    expect(ids).toContain(c.dealId);
  });
});

describe("Jarima ma'lumoti (3.15)", () => {
  it("getPenaltyTaskCandidates faqat penaltyEligible va CANCELLED bo'lmaganlar; tahrirlangan avto → true", async () => {
    const op = await createAndLogin('OPERATOR');
    const c = await clientWithDeal({ ownerId: op.userId });
    const from = new Date(Date.now() - 3600_000);
    const to = new Date(Date.now() + 3 * 86_400_000);
    const manual = (
      await post(op.accessToken, { clientId: c.clientId, type: 'COMPLAINT', dueAt: inMinutes(5) })
    ).body.task;
    const awaiting = await upsertAutoTask({
      clientId: c.clientId,
      kind: 'AWAITING_REPLY',
      dueAt: inMinutes(10),
      line: { code: 'a' },
      actorType: 'SYSTEM',
    });
    expect(awaiting.task!.penaltyEligible).toBe(false);
    let ids = (
      await getPenaltyTaskCandidates({ ownerIds: [op.userId], dueFrom: from, dueTo: to })
    ).map((r) => r.id);
    expect(ids).toEqual([manual.id]);
    const edited = await api()
      .patch(`/api/v1/tasks/${awaiting.task!.id}`)
      .set(bearer(op.accessToken))
      .send({ dueAt: inMinutes(60), version: awaiting.task!.version });
    expect(edited.body).toMatchObject({ origin: 'MANUAL' });
    expect((await task(awaiting.task!.id)).penaltyEligible).toBe(true);
    // Bekor qilingani hisobga olinmaydi.
    await prisma.task.update({ where: { id: manual.id }, data: { status: 'CANCELLED' } });
    ids = (await getPenaltyTaskCandidates({ ownerIds: [op.userId], dueFrom: from, dueTo: to })).map(
      (r) => r.id,
    );
    expect(ids).toEqual([awaiting.task!.id]);
  });
});
