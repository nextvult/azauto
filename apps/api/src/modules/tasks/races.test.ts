import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { inbound, nextExternalId, seedConv, sendAs, waitStatus } from '../../../test/conv.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import {
  clientWithDeal,
  inMinutes,
  manualTask,
  startTaskTestWorkers,
  task,
} from '../../../test/tasks.js';
import { runDuePush } from '../../jobs/tasks.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { loseDeal } from '../deals/deals.service.js';
import { upsertAutoTask } from './auto.service.js';
import { runAutoMaintenance } from './reactions.js';
import { completeTask, createTask } from './tasks.service.js';

/**
 * 3-modul poyga testlari: bir vaqtdagi amallar qulf tartibi (`Client` → `Deal` → `Task`) bilan
 * ketma-ket bajariladi, deadlock yo'q va natija izchil.
 */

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

describe('poygalar', () => {
  it('ikki xodim bir vazifani bir vaqtda bajaradi: bittasi 200, ikkinchisi 409; bitta task.completed', async () => {
    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const c = await clientWithDeal({ ownerId: op.userId });
    const events: string[] = [];
    const off = domainEvents.on('task.completed', (p) => void events.push(p.taskId));
    try {
      for (let i = 0; i < 5; i++) {
        const t = await manualTask(
          actorFor({ id: op.userId, role: 'OPERATOR' }),
          c.clientId,
          'COMPLAINT',
          inMinutes(5),
        );
        const res = await Promise.all(
          [op, admin].map((u) =>
            api()
              .post(`/api/v1/tasks/${t.id}/complete`)
              .set(bearer(u.accessToken))
              .send({ result: 'TALKED', nextDueAt: inMinutes(60), version: t.version }),
          ),
        );
        expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
        const loser = res.find((r) => r.status === 409)!;
        expect(['TASK_NOT_OPEN', 'CONFLICT']).toContain(loser.body.error.code);
        const winner = res.find((r) => r.status === 200)!;
        expect((await task(t.id)).closedById).toBe(winner === res[0] ? op.userId : admin.userId);
      }
      expect(events).toHaveLength(5);
      // Har bajarishda bitta keyingi vazifa (ikkinchi so'rov hech narsa yaratmagan).
      expect(await prisma.task.count({ where: { clientId: c.clientId, status: 'OPEN' } })).toBe(5);
    } finally {
      off();
    }
  });

  it("vazifa yopilayotganda mijozning kiruvchi xabari keladi: deadlock yo'q, ikkalasi ham saqlanadi", async () => {
    const op = await createAndLogin('OPERATOR');
    const ext = nextExternalId();
    const first = await inbound({ text: 'Salom', from: { externalId: ext } });
    const clientId = first.clientId!;
    await prisma.client.update({ where: { id: clientId }, data: { ownerId: op.userId } });
    const actor = actorFor({ id: op.userId, role: 'OPERATOR' });
    for (let i = 0; i < 8; i++) {
      const t = await manualTask(actor, clientId, 'FOLLOW_UP', inMinutes(5));
      const aw = await upsertAutoTask({
        clientId,
        kind: 'AWAITING_REPLY',
        dueAt: inMinutes(3),
        line: { code: 'a' },
        actorType: 'SYSTEM',
      });
      const [done, msg, sent] = await Promise.all([
        completeTask(actor, t.id, {
          result: 'TALKED',
          nextDueAt: inMinutes(90),
          version: t.version,
        }),
        inbound({ text: `Savol ${i}`, from: { externalId: ext } }),
        sendAs(op.accessToken, clientId, { text: `Javob ${i}` }),
      ]);
      expect(done.task.status).toBe('DONE');
      expect(msg.clientId).toBe(clientId);
      expect(sent.status).toBe(201);
      await waitStatus(sent.body.messages[0].id, 'SENT');
      await waitFor(async () => (await task(aw.task!.id)).status === 'DONE', 8000);
    }
    const open = await prisma.task.findMany({
      where: { clientId, status: 'OPEN', type: { in: ['FOLLOW_UP', 'REPLY'] } },
    });
    expect(open).toHaveLength(1);
    const deal = await prisma.deal.findFirstOrThrow({
      where: { clientId, status: { in: ['UNSORTED', 'OPEN'] } },
    });
    expect(deal.primaryTaskId).toBe(open[0]!.id);
  });

  it("fon ishi (30 kunlik tozalash, egasini moslash) va qo'lda tahrir bir vaqtda: natija izchil", async () => {
    const op = await createAndLogin('OPERATOR');
    const other = await createUser();
    const c = await clientWithDeal({ ownerId: op.userId });
    await prisma.client.update({
      where: { id: c.clientId },
      data: { lastMessageAt: new Date(Date.now() - 40 * 86_400_000) },
    });
    for (let i = 0; i < 6; i++) {
      const a = await upsertAutoTask({
        clientId: c.clientId,
        kind: 'SILENCE_1',
        dueAt: inMinutes(5),
        line: { code: 's' },
        actorType: 'SYSTEM',
        ownerId: other.id,
      });
      const t = a.task!;
      const [patch] = await Promise.all([
        api()
          .patch(`/api/v1/tasks/${t.id}`)
          .set(bearer(op.accessToken))
          .send({ dueAt: inMinutes(120), version: t.version }),
        runAutoMaintenance(),
      ]);
      const after = await task(t.id);
      if (patch.status === 200) {
        // Qo'lda tahrir g'olib: vazifa qo'lda, tozalash unga tegmagan (yoki egasini moslagan).
        expect(after).toMatchObject({ status: 'OPEN', origin: 'MANUAL', isAutoSlot: false });
      } else {
        expect(patch.status === 409 || patch.status === 403).toBe(true);
        expect(after).toMatchObject({ status: 'CANCELLED', closeReason: 'CLIENT_INACTIVE' });
      }
      await prisma.task.updateMany({
        where: { clientId: c.clientId, status: 'OPEN' },
        data: { status: 'CANCELLED' },
      });
    }
  });

  it("duePush va muddatni ko'chirish bir vaqtda: push ko'pi bilan bir marta, yangi muddat saqlanadi", async () => {
    const op = await createAndLogin('OPERATOR');
    const actor = actorFor({ id: op.userId, role: 'OPERATOR' });
    const c = await clientWithDeal({ ownerId: op.userId });
    for (let i = 0; i < 6; i++) {
      const t = await manualTask(actor, c.clientId, 'COMPLAINT', new Date(Date.now() - 30_000));
      const next = inMinutes(300);
      const [patch] = await Promise.all([
        api()
          .patch(`/api/v1/tasks/${t.id}`)
          .set(bearer(op.accessToken))
          .send({ dueAt: next, version: t.version }),
        runDuePush(),
        runDuePush(),
      ]);
      expect(patch.status).toBe(200);
      const after = await task(t.id);
      expect(after.dueAt.toISOString()).toBe(next.toISOString());
      // PATCH push'dan keyin bo'lsa — `duePushSentAt` tozalangan; oldin bo'lsa — push yo'q.
      expect(after.duePushSentAt).toBeNull();
    }
  });

  it("murojaat yopilishi va vazifa qo'yish bir vaqtda (1-modul qulf tartibi): deadlock yo'q", async () => {
    const op = await createUser();
    const actor = actorFor(op);
    for (let i = 0; i < 6; i++) {
      const c = await clientWithDeal({ ownerId: op.id });
      const t = await manualTask(actor, c.clientId, 'FOLLOW_UP', inMinutes(30));
      const results = await Promise.allSettled([
        loseDeal(c.dealId, { reasonCode: 'OUT_OF_STOCK', productText: 'Fara' }, actor),
        completeTask(actor, t.id, {
          result: 'TALKED',
          nextDueAt: inMinutes(60),
          version: t.version,
        }),
        createTask({ clientId: c.clientId, type: 'REPLY', dueAt: inMinutes(10) }, actor),
      ]);
      for (const r of results) {
        if (r.status === 'rejected') {
          expect(String(r.reason)).not.toMatch(/deadlock/i);
        }
      }
      expect(results[0].status).toBe('fulfilled');
      await waitFor(async () => {
        const open = await prisma.task.count({
          where: { dealId: c.dealId, status: 'OPEN', type: { in: ['FOLLOW_UP', 'REPLY'] } },
        });
        return open === 0;
      }, 8000);
    }
  });
});
