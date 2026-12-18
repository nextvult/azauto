import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { seedConv } from '../../../test/conv.js';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import {
  clientWithDeal,
  inMinutes,
  manualTask,
  startTaskTestWorkers,
} from '../../../test/tasks.js';
import { prisma } from '../../lib/prisma.js';
import { trashClients } from '../clients/clients.admin.js';
import { upsertAutoTask } from './auto.service.js';
import { getBoard, getOverdueCountsByOwner, getTaskCounts } from './board.service.js';

/** 3-modul: vazifalar doskasi va ko'rinish (3.5, 3.6, 3.28 «Doska va ko'rinish»). */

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

type Card = { id: string };
const ids = (items: Card[]) => items.map((i) => i.id);

describe('doska (3.6)', () => {
  it("Asia/Tashkent, hozir 23:30: 23:45 — «Bugun», ertaga 00:10 — «Keyingi kunlar», 23:00 — «Muddati o'tgan»", async () => {
    const op = await createUser();
    const actor = actorFor(op);
    const c = await clientWithDeal({ ownerId: op.id });
    const now = new Date('2030-01-10T18:30:00Z'); // 23:30 Toshkent
    const late = await manualTask(actor, c.clientId, 'COMPLAINT', new Date('2030-01-10T18:00:00Z'));
    const today = await manualTask(
      actor,
      c.clientId,
      'COMPLAINT',
      new Date('2030-01-10T18:45:00Z'),
    );
    const next = await manualTask(actor, c.clientId, 'COMPLAINT', new Date('2030-01-10T19:10:00Z'));
    const b = await getBoard(actor, {}, now);
    expect(ids(b.columns.overdue.items)).toEqual([late.id]);
    expect(ids(b.columns.today.items)).toEqual([today.id]);
    expect(ids(b.columns.upcoming.items)).toEqual([next.id]);
    expect([b.columns.overdue.count, b.columns.today.count, b.columns.upcoming.count]).toEqual([
      1, 1, 1,
    ]);
    expect(b.tomorrowStartsAt).toBe('2030-01-10T19:00:00.000Z');
    expect(await getTaskCounts(actor, 'RETAIL', now)).toEqual({
      overdue: 1,
      today: 1,
      upcoming: 1,
    });
  });

  it("operator faqat o'zinikini ko'radi (ownerId e'tiborsiz); admin xodim filtri bilan; owner faqat adminga", async () => {
    const op = await createAndLogin('OPERATOR');
    const op2 = await createUser();
    const admin = await createAndLogin('ADMIN');
    const c1 = await clientWithDeal({ ownerId: op.userId });
    const c2 = await clientWithDeal({ ownerId: op2.id });
    const mine = await manualTask(
      actorFor({ id: op.userId, role: 'OPERATOR' }),
      c1.clientId,
      'COMPLAINT',
      inMinutes(5),
    );
    const theirs = await manualTask(actorFor(op2), c2.clientId, 'COMPLAINT', inMinutes(5));
    const opBoard = await api()
      .get(`/api/v1/tasks/board?ownerId=${op2.id}`)
      .set(bearer(op.accessToken));
    expect(opBoard.status).toBe(200);
    expect(ids(opBoard.body.columns.today.items)).toEqual([mine.id]);
    expect(opBoard.body.columns.today.items[0].owner).toBeUndefined();
    const all = await api().get('/api/v1/tasks/board').set(bearer(admin.accessToken));
    expect(ids(all.body.columns.today.items).sort()).toEqual([mine.id, theirs.id].sort());
    const filtered = await api()
      .get(`/api/v1/tasks/board?ownerId=${op2.id}`)
      .set(bearer(admin.accessToken));
    expect(ids(filtered.body.columns.today.items)).toEqual([theirs.id]);
    expect(filtered.body.columns.today.items[0].owner).toEqual({ id: op2.id, name: op2.name });
    expect(filtered.body.columns.today.items[0]).toMatchObject({
      type: 'COMPLAINT',
      isOverdue: false,
      client: { id: c2.clientId, number: c2.number },
      actions: [],
      version: 0,
    });
    expect(await getOverdueCountsByOwner('RETAIL', [op.userId])).toEqual({ [op.userId]: 0 });
  });

  it("optom mijoz vazifasi Dona doskasida ko'rinmaydi; savatdagi mijoz vazifasi ko'rinmaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    const adminActor = actorFor({ id: admin.userId, role: 'ADMIN' }, 'RETAIL');
    const wm = await createUser({ role: 'WHOLESALE_MANAGER' });
    const wh = await clientWithDeal({ ownerId: wm.id, segment: 'WHOLESALE' });
    const whTask = await manualTask(actorFor(wm), wh.clientId, 'COMPLAINT', inMinutes(5));
    const r = await clientWithDeal({ ownerId: null });
    const rTask = await manualTask(adminActor, r.clientId, 'COMPLAINT', inMinutes(5));
    const gone = await clientWithDeal({ ownerId: null });
    const goneTask = await manualTask(adminActor, gone.clientId, 'COMPLAINT', inMinutes(5));
    await trashClients(adminActor, [gone.clientId]);
    const b = await api().get('/api/v1/tasks/board').set(bearer(admin.accessToken));
    expect(ids(b.body.columns.today.items)).toEqual([rTask.id]);
    const wb = await api()
      .get('/api/v1/tasks/board')
      .set(bearer(admin.accessToken))
      .set('x-segment', 'WHOLESALE');
    expect(ids(wb.body.columns.today.items)).toEqual([whTask.id]);
    expect(ids(b.body.columns.today.items)).not.toContain(goneTask.id);
  });

  it("only=RECONTACT isRecontact va FOLLOW_UP rolli bosqich vazifalari; nomi o'zgarsa ham; only=AUTO", async () => {
    const admin = await createAndLogin('ADMIN');
    const actor = actorFor({ id: admin.userId, role: 'ADMIN' }, 'RETAIL');
    const a = await clientWithDeal({ ownerId: null });
    const b = await clientWithDeal({ ownerId: null });
    const c = await clientWithDeal({ ownerId: null });
    const rec = await upsertAutoTask({
      clientId: a.clientId,
      kind: 'SILENCE_2',
      dueAt: inMinutes(5),
      line: { code: 'x' },
      actorType: 'SYSTEM',
      ownerId: admin.userId,
    });
    const stage = await prisma.pipelineStage.findFirstOrThrow({
      where: { segment: 'RETAIL', role: 'FOLLOW_UP' },
    });
    await prisma.pipelineStage.update({ where: { id: stage.id }, data: { nameUz: 'Boshqa nom' } });
    await prisma.deal.update({ where: { id: b.dealId }, data: { stageId: stage.id } });
    const inStage = await manualTask(actor, b.clientId, 'COMPLAINT', inMinutes(5));
    await manualTask(actor, c.clientId, 'COMPLAINT', inMinutes(5));
    const r = await api().get('/api/v1/tasks/board?only=RECONTACT').set(bearer(admin.accessToken));
    expect(ids(r.body.columns.today.items).sort()).toEqual([rec.task!.id, inStage.id].sort());
    const au = await api().get('/api/v1/tasks/board?only=AUTO').set(bearer(admin.accessToken));
    expect(ids(au.body.columns.today.items)).toEqual([rec.task!.id]);
    const counts = await api().get('/api/v1/tasks/counts').set(bearer(admin.accessToken));
    expect(counts.body).toEqual({
      overdue: 0,
      today: 3,
      upcoming: 0,
      auto: 1,
      recontact: 2,
      done: 0,
    });
  });

  it("«Bajarilganlar»da CANCELLED yo'q, yangisi tepada; kursor bilan sahifalash", async () => {
    const op = await createAndLogin('OPERATOR');
    const actor = actorFor({ id: op.userId, role: 'OPERATOR' });
    const c = await clientWithDeal({ ownerId: op.userId });
    const { completeTask } = await import('./tasks.service.js');
    const done: string[] = [];
    for (let i = 0; i < 3; i++) {
      const t = await manualTask(actor, c.clientId, 'COMPLAINT', inMinutes(5));
      await completeTask(actor, t.id, { result: 'TALKED', version: t.version });
      done.push(t.id);
    }
    const cancelled = await manualTask(actor, c.clientId, 'COMPLAINT', inMinutes(5));
    await prisma.task.update({
      where: { id: cancelled.id },
      data: { status: 'CANCELLED', cancelledAt: new Date(), completedAt: new Date() },
    });
    const p1 = await api().get('/api/v1/tasks/done?limit=2').set(bearer(op.accessToken));
    expect(ids(p1.body.items)).toEqual([done[2], done[1]]);
    const p2 = await api()
      .get(`/api/v1/tasks/done?limit=2&cursor=${p1.body.nextCursor}`)
      .set(bearer(op.accessToken));
    expect(ids(p2.body.items)).toEqual([done[0]]);
    expect(p2.body.nextCursor).toBeNull();
    expect(p1.body.items[0]).toMatchObject({ status: 'DONE', result: 'TALKED' });
  });

  it("q: mijoz ismi (kirillcha ham), mijoz raqami va vazifa matni bo'yicha", async () => {
    const admin = await createAndLogin('ADMIN');
    const actor = actorFor({ id: admin.userId, role: 'ADMIN' }, 'RETAIL');
    const a = await clientWithDeal({ ownerId: null, name: 'Алишер Каримов' });
    const b = await clientWithDeal({ ownerId: null, name: 'Bobur' });
    const c = await clientWithDeal({ ownerId: null, name: 'Sardor' });
    const ta = await manualTask(actor, a.clientId, 'COMPLAINT', inMinutes(5));
    const tb = await manualTask(actor, b.clientId, 'COMPLAINT', inMinutes(5));
    const tc = await manualTask(actor, c.clientId, 'COMPLAINT', inMinutes(5), {
      text: 'Moy filtrini tekshirish',
    });
    const q = async (s: string) =>
      ids(
        (
          await api()
            .get(`/api/v1/tasks/board?q=${encodeURIComponent(s)}`)
            .set(bearer(admin.accessToken))
        ).body.columns.today.items,
      );
    expect(await q('алишер')).toEqual([ta.id]);
    await prisma.client.update({ where: { id: b.clientId }, data: { number: 4321 } });
    expect(await q('4321')).toEqual([tb.id]);
    expect(await q('filtrini')).toEqual([tc.id]);
  });

  it("ustunni sahifalash (20 tadan) va noto'g'ri ustun → 400 TASK_COLUMN_INVALID", async () => {
    const op = await createAndLogin('OPERATOR');
    const actor = actorFor({ id: op.userId, role: 'OPERATOR' });
    const c = await clientWithDeal({ ownerId: op.userId });
    for (let i = 0; i < 23; i++) {
      await manualTask(actor, c.clientId, 'COMPLAINT', new Date(Date.now() - (i + 1) * 60_000));
    }
    const b = await api().get('/api/v1/tasks/board').set(bearer(op.accessToken));
    expect(b.body.columns.overdue.count).toBe(23);
    expect(b.body.columns.overdue.items).toHaveLength(20);
    const more = await api()
      .get(`/api/v1/tasks/board/overdue?cursor=${b.body.columns.overdue.nextCursor}`)
      .set(bearer(op.accessToken));
    expect(more.body.items).toHaveLength(3);
    expect(more.body.nextCursor).toBeNull();
    const bad = await api().get('/api/v1/tasks/board/later').set(bearer(op.accessToken));
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('TASK_COLUMN_INVALID');
    const badges = await api().get('/api/v1/badges').set(bearer(op.accessToken));
    expect(badges.body).toMatchObject({ tasksOverdue: 23, notificationsUnread: 0 });
    expect(typeof badges.body.conversationsUnread).toBe('number');
  });

  it('GET /clients/:id/tasks: asosiy vazifa, ochiqlar va oxirgi bajarilganlar', async () => {
    const op = await createAndLogin('OPERATOR');
    const actor = actorFor({ id: op.userId, role: 'OPERATOR' });
    const c = await clientWithDeal({ ownerId: op.userId });
    const fu = await manualTask(actor, c.clientId, 'FOLLOW_UP', inMinutes(60));
    const cmp = await manualTask(actor, c.clientId, 'COMPLAINT', inMinutes(5));
    const r = await api().get(`/api/v1/clients/${c.clientId}/tasks`).set(bearer(op.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.primaryTask.id).toBe(fu.id);
    expect(ids(r.body.open)).toEqual([cmp.id, fu.id]);
    expect(r.body.recentDone).toEqual([]);
    const missing = await api()
      .get('/api/v1/clients/0193b000-0000-7000-8000-000000000000/tasks')
      .set(bearer(op.accessToken));
    expect(missing.status).toBe(404);
  });
});
