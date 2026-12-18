import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Worker } from 'bullmq';
import { prisma, queryStats } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { registerStaffPort, resetStaffPort } from '../../lib/staff.js';
import { actorFor } from '../../../test/actor.js';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import { dealAt, msg, rollupNow, startM7TestWorkers } from '../../../test/m7.js';
import { postOrder, product, seedSales } from '../../../test/sales.js';
import { manualTask } from '../../../test/tasks.js';
import { taskSource } from '../analytics/sources/tasks.js';
import { getTeam } from './dashboard.service.js';

/** 7-modul: ish stoli (7.5, 7.19 «Ish stoli»). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startM7TestWorkers();
});
afterAll(async () => {
  resetStaffPort();
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedSales();
});

const past = () => new Date(Date.now() - 3600_000);

describe('ish stoli', () => {
  it('operator faqat o‘zinikini ko‘radi; unsortedCount hammaga bir xil; /team → 403', async () => {
    const op = await createAndLogin('OPERATOR');
    const other = await createUser({ role: 'OPERATOR' });
    const adm = await createAndLogin('ADMIN');
    const p = await product({ retailPrice: '1000', stock: '50' });
    const mine = await dealAt({ ownerId: op.user.id });
    await dealAt({ ownerId: other.id });
    await dealAt({ open: false });
    // Vazifalar: o'ziniki muddati o'tgan, boshqaniki ham.
    const t1 = await manualTask(
      actorFor(op.user),
      mine.clientId,
      'FOLLOW_UP',
      new Date(Date.now() + 60_000),
    );
    await prisma.task.update({ where: { id: t1.id }, data: { dueAt: past() } });
    const o = await postOrder(op.accessToken, {
      clientId: mine.clientId,
      items: [{ productId: p.id, quantity: '2' }],
    });
    expect(o.status).toBe(201);
    const o2 = await postOrder(adm.accessToken, {
      clientId: (await dealAt()).clientId,
      items: [{ productId: p.id, quantity: '1' }],
    });
    expect(o2.status).toBe(201);
    await rollupNow();

    const r = await api().get('/api/v1/dashboard').set(bearer(op.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.view).toBe('OWN');
    expect(r.body.tasks).toMatchObject({ overdue: 1 });
    const openMine = (r.body.deals.byStage as Array<{ count: number }>).reduce(
      (a, x) => a + x.count,
      0,
    );
    expect(openMine).toBe(1);
    expect(r.body.deals.unsortedCount).toBe(1);
    expect(r.body.orders).toEqual({ count: 1, sumUzs: '2000.00' });
    expect(r.body.system).toBeUndefined();
    expect(r.body.links).toBeUndefined();

    const a = await api().get('/api/v1/dashboard').set(bearer(adm.accessToken));
    expect(a.body.view).toBe('ADMIN');
    expect(a.body.deals.unsortedCount).toBe(1);
    const openAll = (a.body.deals.byStage as Array<{ count: number }>).reduce(
      (x, y) => x + y.count,
      0,
    );
    expect(openAll).toBe(3); // UNSORTED byStage'ga kirmaydi
    expect(a.body.orders).toEqual({ count: 2, sumUzs: '3000.00' });
    expect(a.body.system).toHaveProperty('overall');
    expect(a.body.links).toEqual(['CONVERSATION_ANALYSIS', 'RECEIPT_SEARCH', 'SYSTEM_STATUS']);

    expect((await api().get('/api/v1/dashboard/team').set(bearer(op.accessToken))).status).toBe(
      403,
    );
    expect((await api().get('/api/v1/dashboard')).status).toBe(401);
  });

  it('admin jamoa jadvali: javob, qo‘ng‘iroq, kechikkan vazifa, savdo; izoh va AI javobga kirmaydi', async () => {
    const adm = await createAndLogin('ADMIN');
    const op = await createUser({ role: 'OPERATOR', name: 'Bek' });
    const op2 = await createUser({ role: 'OPERATOR', name: 'Ali' });
    await createUser({ role: 'WHOLESALE_MANAGER', name: 'Optom' });
    const now = new Date();
    const cl = [await dealAt({ ownerId: op.id }), await dealAt({ ownerId: op.id }), await dealAt()];
    for (const c of cl)
      await msg({ clientId: c.clientId, at: now, direction: 'OUT', userId: op.id });
    // Bir mijozga ikkinchi javob — turli mijozlar soni o'zgarmaydi.
    await msg({ clientId: cl[0]!.clientId, at: now, direction: 'OUT', userId: op.id });
    await msg({ clientId: cl[2]!.clientId, at: now, direction: 'INTERNAL', userId: op.id });
    const extra = await dealAt();
    await msg({
      clientId: extra.clientId,
      at: now,
      direction: 'OUT',
      authorType: 'AI',
      userId: op.id,
    });
    // 2 ta kiruvchi gaplashilgan, 1 ta javobsiz qo'ng'iroq.
    await msg({
      clientId: cl[0]!.clientId,
      at: now,
      direction: 'IN',
      userId: op.id,
      type: 'CALL',
      durationSec: 30,
    });
    await msg({
      clientId: cl[1]!.clientId,
      at: now,
      direction: 'IN',
      userId: op.id,
      type: 'CALL',
      durationSec: 45,
    });
    await msg({
      clientId: cl[1]!.clientId,
      at: now,
      direction: 'OUT',
      userId: op.id,
      type: 'CALL',
      durationSec: 0,
    });
    const t = await manualTask(
      actorFor(op),
      cl[0]!.clientId,
      'FOLLOW_UP',
      new Date(Date.now() + 60_000),
    );
    await prisma.task.update({ where: { id: t.id }, data: { dueAt: past() } });
    const p = await product({ retailPrice: '500', stock: '20' });
    for (const c of cl.slice(0, 2)) {
      const o = await postOrder(adm.accessToken, {
        clientId: c.clientId,
        items: [{ productId: p.id, quantity: '1' }],
      });
      await prisma.order.update({ where: { id: o.body.id }, data: { sellerId: op.id } });
    }
    await rollupNow();
    registerStaffPort({
      getTodayAttendance: (ids) =>
        Promise.resolve(
          new Map(ids.filter((i) => i === op.id).map((i) => [i, { state: 'AT_WORK' as const }])),
        ),
      recordActivity: () => Promise.resolve(),
    });
    const r = await api().get('/api/v1/dashboard/team').set(bearer(adm.accessToken));
    resetStaffPort();
    expect(r.status).toBe(200);
    expect(r.body.items.map((x: { name: string }) => x.name)).toEqual(['Ali', 'Bek']);
    const row = r.body.items.find((x: { userId: string }) => x.userId === op.id);
    expect(row).toMatchObject({
      attendance: { state: 'AT_WORK' },
      replies: 3,
      calls: 2,
      openDeals: 2,
      overdueTasks: 1,
      salesCount: 2,
      salesSumUzs: '1000.00',
    });
    const row2 = r.body.items.find((x: { userId: string }) => x.userId === op2.id);
    expect(row2).toMatchObject({ attendance: null, replies: 0, calls: 0, salesCount: 0 });
  });

  it('bitta blok xato bersa qolganlari qaytadi, o‘sha blok { error }', async () => {
    const adm = await createAndLogin('ADMIN');
    const orig = taskSource.counts;
    taskSource.counts = () => Promise.reject(new Error('tasks yiqildi'));
    try {
      const r = await api().get('/api/v1/dashboard').set(bearer(adm.accessToken));
      expect(r.status).toBe(200);
      expect(r.body.tasks).toEqual({ error: { code: 'INTERNAL' } });
      expect(r.body.deals).toHaveProperty('unsortedCount');
      expect(r.body.orders).toHaveProperty('count');
    } finally {
      taskSource.counts = orig;
    }
  });

  it('20 xodimli jadval: SQL so‘rovlar soni xodimlar soniga bog‘liq emas (≤ 7)', async () => {
    const adm = actorFor(await createUser({ role: 'ADMIN' }), 'RETAIL');
    const users = [];
    for (let i = 0; i < 20; i += 1) users.push(await createUser({ role: 'OPERATOR' }));
    for (const u of users.slice(0, 5)) {
      const c = await dealAt({ ownerId: u.id });
      await msg({ clientId: c.clientId, at: new Date(), direction: 'OUT', userId: u.id });
    }
    await redis.del('dash:team:RETAIL');
    await getTeam(adm); // sozlamalar keshi isiydi
    await redis.del('dash:team:RETAIL');
    queryStats.count = 0;
    const t = await getTeam(adm);
    expect(t.items).toHaveLength(20);
    expect(queryStats.count).toBeLessThanOrEqual(7);
    // Kesh: ikkinchi chaqiruv bazaga bormaydi.
    queryStats.count = 0;
    await getTeam(adm);
    expect(queryStats.count).toBe(0);
  });
});
