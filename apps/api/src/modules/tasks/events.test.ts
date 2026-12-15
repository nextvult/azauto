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
import { prisma } from '../../lib/prisma.js';
import { moveClientSegment, restoreClient, trashClients } from '../clients/clients.admin.js';
import { mergeClients } from '../clients/merge.service.js';
import { loseDeal } from '../deals/deals.service.js';
import { upsertAutoTask } from './auto.service.js';

/** 3-modul: 1-modul hodisalariga reaksiya va merge hook (3.13.3, 3.14, 3.28). */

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

const auto = (clientId: string, kind: string, dueAt: Date, ownerId?: string) =>
  upsertAutoTask({
    clientId,
    kind,
    dueAt,
    line: { code: `task.auto.${kind}` },
    actorType: 'SYSTEM',
    ...(ownerId ? { ownerId } : {}),
  });

describe('1-modul hodisalari (3.14)', () => {
  it("deal.closed (LOST): aloqa va avtomatik vazifalar bekor, qo'lda COMPLAINT va CHECK_AND_REPLY qoladi; primaryTaskId yangilanadi", async () => {
    const op = await createUser();
    const actor = actorFor(op);
    const c = await clientWithDeal({ ownerId: op.id });
    const fu = await manualTask(actor, c.clientId, 'FOLLOW_UP', inMinutes(60));
    const cmp = await manualTask(actor, c.clientId, 'COMPLAINT', inMinutes(60));
    const chk = await manualTask(actor, c.clientId, 'CHECK_AND_REPLY', inMinutes(120));
    const aw = await auto(c.clientId, 'AWAITING_REPLY', inMinutes(1));
    const pr = await auto(c.clientId, 'PURCHASE_REMINDER', inMinutes(10_000));
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: c.dealId } })).primaryTaskId).toBe(
      aw.task!.id,
    );
    await loseDeal(c.dealId, { reasonCode: 'PRICE' }, actor);
    await waitFor(async () => (await task(fu.id)).status === 'CANCELLED', 8000);
    expect(await task(fu.id)).toMatchObject({ closeReason: 'DEAL_CLOSED', closedByType: 'SYSTEM' });
    expect(await task(aw.task!.id)).toMatchObject({
      status: 'CANCELLED',
      closeReason: 'DEAL_CLOSED',
    });
    expect((await task(cmp.id)).status).toBe('OPEN');
    expect((await task(chk.id)).status).toBe('OPEN');
    expect((await task(pr.task!.id)).status).toBe('OPEN');
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: c.dealId } })).primaryTaskId).toBe(
      chk.id,
    );
  });

  it("client.assigned: eski mas'ul vazifalari yangisiga, uchinchi xodimniki o'zgarmaydi; yangi mas'ulga DEAL_ASSIGNED", async () => {
    const admin = await createAndLogin('ADMIN');
    const oldOp = await createUser();
    const newOp = await createUser();
    const third = await createUser();
    const c = await clientWithDeal({ ownerId: oldOp.id });
    const t1 = await manualTask(actorFor(oldOp), c.clientId, 'COMPLAINT', inMinutes(60));
    const t3 = await manualTask(
      actorFor({ id: admin.userId, role: 'ADMIN' }, 'RETAIL'),
      c.clientId,
      'COMPLAINT',
      inMinutes(60),
      { ownerId: third.id },
    );
    const a = await auto(c.clientId, 'AWAITING_REPLY', inMinutes(5));
    expect(a.task!.ownerId).toBe(oldOp.id);
    const res = await api()
      .post('/api/v1/clients/assign')
      .set(bearer(admin.accessToken))
      .send({ clientIds: [c.clientId], ownerId: newOp.id, reason: 'Navbat' });
    expect(res.status).toBe(200);
    // Sync tinglovchi: javob qaytganda vazifalar allaqachon o'tgan.
    expect((await task(t1.id)).ownerId).toBe(newOp.id);
    expect((await task(a.task!.id)).ownerId).toBe(newOp.id);
    expect((await task(t3.id)).ownerId).toBe(third.id);
    await waitFor(
      async () => (await prisma.notification.count({ where: { type: 'DEAL_ASSIGNED' } })) > 0,
    );
    const n = await prisma.notification.findMany({ where: { type: 'DEAL_ASSIGNED' } });
    // Yangi mas'ul + admin nusxasi; amalni qilgan admin o'zi chiqariladi.
    expect(n.map((x) => x.userId)).toEqual([newOp.id]);
    expect(n[0]!.data).toMatchObject({ count: 1 });
  });

  it("mas'ul olib tashlansa: qo'lda vazifalar eski egasida, avtomatiklar zaxira egaga", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await createUser();
    const c = await clientWithDeal({ ownerId: op.id });
    const m = await manualTask(actorFor(op), c.clientId, 'COMPLAINT', inMinutes(60));
    const a = await auto(c.clientId, 'AWAITING_REPLY', inMinutes(5));
    await api()
      .post('/api/v1/clients/assign')
      .set(bearer(admin.accessToken))
      .send({ clientIds: [c.clientId], ownerId: null, reason: 'Olib tashlash' });
    expect((await task(m.id)).ownerId).toBe(op.id);
    // RETAIL: taqsimot a'zolaridan (op — yagona a'zo).
    expect((await task(a.task!.id)).ownerId).toBe(op.id);
  });

  it("savatga yuborish hamma ochiq vazifani bekor qiladi; tiklash qo'lda vazifalarni qaytaradi", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const adminActor = actorFor(admin, 'RETAIL');
    const op = await createUser();
    const c = await clientWithDeal({ ownerId: op.id });
    const fu = await manualTask(actorFor(op), c.clientId, 'FOLLOW_UP', inMinutes(60));
    const cmp = await manualTask(actorFor(op), c.clientId, 'COMPLAINT', inMinutes(60));
    const a = await auto(c.clientId, 'AWAITING_REPLY', inMinutes(5));
    await trashClients(adminActor, [c.clientId]);
    await waitFor(async () => (await task(cmp.id)).status === 'CANCELLED', 8000);
    for (const id of [fu.id, cmp.id, a.task!.id]) {
      expect(await task(id)).toMatchObject({ status: 'CANCELLED', closeReason: 'CLIENT_TRASHED' });
    }
    await restoreClient(adminActor, c.clientId);
    await waitFor(async () => (await task(cmp.id)).status === 'OPEN', 8000);
    expect((await task(fu.id)).status).toBe('OPEN');
    expect(await task(fu.id)).toMatchObject({ closeReason: null, cancelledAt: null });
    expect((await task(a.task!.id)).status).toBe('CANCELLED');
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: c.dealId } })).primaryTaskId).toBe(
      fu.id,
    );
  });

  it("segment almashtirish: hamma vazifa segmenti yangilanadi, ochiqlari yangi mas'ulga", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const op = await createUser();
    const wm = await createUser({ role: 'WHOLESALE_MANAGER' });
    const c = await clientWithDeal({ ownerId: op.id });
    const t = await manualTask(actorFor(op), c.clientId, 'COMPLAINT', inMinutes(60));
    const r = await moveClientSegment(actorFor(admin, 'RETAIL'), c.clientId, 'WHOLESALE');
    expect(r.ownerId).toBe(wm.id);
    expect(await task(t.id)).toMatchObject({ segment: 'WHOLESALE', ownerId: wm.id });
  });
});

describe('merge hook (3.14.1)', () => {
  it("ikkala kartada slot bo'lsa bittasi qoladi; ikkita aloqa vazifasidan qo'lda qo'yilgani qoladi; hammasi asosiy kartaga", async () => {
    const admin = await createUser({ role: 'ADMIN' });
    const adminActor = actorFor(admin, 'RETAIL');
    const op = await createUser();
    const p = await clientWithDeal({ ownerId: op.id, name: 'Asosiy' });
    const s = await clientWithDeal({ ownerId: op.id, name: 'Ikkinchi' });
    const slotP = await auto(p.clientId, 'AWAITING_REPLY', inMinutes(30));
    const slotS = await auto(s.clientId, 'CALL_MISSED', inMinutes(60));
    // Asosiy kartada avtomatik aloqa vazifasi, ikkinchisida — qo'lda.
    const autoFu = await upsertAutoTask({
      clientId: p.clientId,
      kind: 'FOLLOW_UP_AUTO',
      dueAt: inMinutes(10),
      line: { code: 'fu' },
      actorType: 'SYSTEM',
    });
    const manualFu = await manualTask(actorFor(op), s.clientId, 'FOLLOW_UP', inMinutes(120));
    const cmp = await manualTask(actorFor(op), s.clientId, 'COMPLAINT', inMinutes(120));
    await upsertAutoTask({
      clientId: s.clientId,
      kind: 'AWAITING_REPLY',
      dueAt: inMinutes(5),
      line: { code: 'x' },
      actorType: 'SYSTEM',
      dedupeKey: 'k1',
    });
    await mergeClients(p.clientId, s.clientId, adminActor);
    const open = await prisma.task.findMany({ where: { status: 'OPEN' } });
    expect(open.every((t) => t.clientId === p.clientId)).toBe(true);
    const slots = open.filter((t) => t.isAutoSlot);
    expect(slots).toHaveLength(1);
    expect(slots[0]!.id).toBe(slotP.task!.id);
    expect(slots[0]).toMatchObject({ closeOnlyByCall: true, autoKind: 'CALL_MISSED' });
    expect(await task(slotS.task!.id)).toMatchObject({
      status: 'CANCELLED',
      closeReason: 'DUPLICATE',
    });
    const contact = open.filter((t) => t.type === 'FOLLOW_UP');
    expect(contact.map((t) => t.id)).toEqual([manualFu.id]);
    expect(await task(autoFu.task!.id)).toMatchObject({
      status: 'CANCELLED',
      closeReason: 'DUPLICATE',
    });
    expect((await task(cmp.id)).clientId).toBe(p.clientId);
    const deals = await prisma.deal.findMany({
      where: { clientId: p.clientId, status: { in: ['UNSORTED', 'OPEN'] } },
    });
    expect(deals).toHaveLength(1);
    expect(contact[0]!.dealId).toBe(deals[0]!.id);
    expect(deals[0]!.primaryTaskId).toBe(slots[0]!.id);
    expect(await prisma.taskDedupKey.count({ where: { clientId: p.clientId } })).toBe(1);
  });
});
