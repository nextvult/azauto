import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Worker } from 'bullmq';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { listReportSections } from '../../lib/registries.js';
import { addDays } from '../../lib/time.js';
import { actorFor } from '../../../test/actor.js';
import { createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import { at, dealAt, msg, rollupNow, startM7TestWorkers, today } from '../../../test/m7.js';
import { postOrder, product, seedSales } from '../../../test/sales.js';
import { manualTask } from '../../../test/tasks.js';
import {
  dailyEmployeesSection,
  getSalesToday,
  getStaffDailyMetrics,
  getStaffPlan,
  getTeamDailyAverages,
  weekCompareSection,
} from './staff.service.js';

/** 7.21: boshqa modullarga beriladigan servislar va 7-modul tinglovchilari. */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startM7TestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedSales();
});

describe('shartnoma servislari (7.21)', () => {
  it('getStaffDailyMetrics: javob, mijoz, qo‘ng‘iroqlar, savdo, kechikkan vazifa', async () => {
    const a = await createAndLogin('ADMIN');
    const op = await createUser({ role: 'OPERATOR' });
    const d = await today();
    const now = new Date();
    const c1 = await dealAt({ ownerId: op.id });
    const c2 = await dealAt({ ownerId: op.id });
    await msg({ clientId: c1.clientId, at: now, direction: 'OUT', userId: op.id });
    await msg({ clientId: c1.clientId, at: now, direction: 'OUT', userId: op.id });
    await msg({ clientId: c2.clientId, at: now, direction: 'OUT', userId: op.id });
    await msg({
      clientId: c2.clientId,
      at: now,
      direction: 'OUT',
      userId: op.id,
      type: 'CALL',
      durationSec: 90,
    });
    await msg({
      clientId: c2.clientId,
      at: now,
      direction: 'OUT',
      userId: op.id,
      type: 'CALL',
      durationSec: 0,
    });
    await msg({
      clientId: c1.clientId,
      at: now,
      direction: 'IN',
      userId: op.id,
      type: 'CALL',
      durationSec: 30,
    });
    // Kecha — bugungi hisobga kirmaydi.
    await msg({
      clientId: c1.clientId,
      at: await at(addDays(d, -1)),
      direction: 'OUT',
      userId: op.id,
    });
    const t = await manualTask(
      actorFor(op),
      c1.clientId,
      'FOLLOW_UP',
      new Date(Date.now() + 60_000),
    );
    await prisma.task.update({
      where: { id: t.id },
      data: { dueAt: new Date(Date.now() - 60_000) },
    });
    const p = await product({ retailPrice: '250', stock: '10' });
    const o = await postOrder(a.accessToken, {
      clientId: c1.clientId,
      items: [{ productId: p.id, quantity: '2' }],
    });
    await prisma.order.update({ where: { id: o.body.id }, data: { sellerId: op.id } });
    await rollupNow();
    const m = await getStaffDailyMetrics({ userIds: [op.id, op.id], date: d });
    expect(m).toEqual({
      [op.id]: {
        messages: 3,
        repliedClients: 2,
        salesCount: 1,
        salesSumUzs: '500.00',
        overdueTasks: 1,
        callsOut: 2,
        callsIn: 1,
        callsNotReached: 1,
        talkSec: 120,
      },
    });
    expect(await getStaffDailyMetrics({ userIds: [], date: d })).toEqual({});

    const s = await getSalesToday({ segment: 'RETAIL' });
    expect(s).toEqual({
      count: 1,
      sumUzs: '500.00',
      bySeller: [{ sellerId: op.id, count: 1, sumUzs: '500.00' }],
    });
    expect((await getSalesToday({ segment: 'WHOLESALE' })).count).toBe(0);
  });

  it('getTeamDailyAverages: faqat faol xodimlar o‘rtachasi', async () => {
    const op1 = await createUser({ role: 'OPERATOR' });
    const op2 = await createUser({ role: 'OPERATOR' });
    await createUser({ role: 'OPERATOR' }); // nofaol (bugun harakatsiz)
    const now = new Date();
    for (let i = 0; i < 3; i += 1) {
      const c = await dealAt();
      await msg({ clientId: c.clientId, at: now, direction: 'OUT', userId: op1.id });
    }
    const c = await dealAt();
    await msg({ clientId: c.clientId, at: now, direction: 'OUT', userId: op2.id });
    await msg({
      clientId: c.clientId,
      at: now,
      direction: 'OUT',
      userId: op2.id,
      type: 'CALL',
      durationSec: 10,
    });
    const r = await getTeamDailyAverages({ segment: 'RETAIL', date: await today() });
    // op1: 3 xabar, 3 mijoz, 0 qo'ng'iroq; op2: 1 xabar, 1 mijoz, 1 qo'ng'iroq.
    expect(r).toEqual({ messages: 2, calls: 0.5, repliedClients: 2 });
  });

  it('getStaffPlan: ish kunlari o‘rtachasi × 1.1, minimumlar bilan', async () => {
    const op = await createUser({ role: 'OPERATOR' });
    const d = await today();
    const clients = [];
    for (let i = 0; i < 10; i += 1) clients.push((await dealAt()).clientId);
    // d-1: 10 mijoz + 2 gaplashilgan qo'ng'iroq; d-2: 6 mijoz; d-3: 1 mijoz (ish kuni emas, < 3).
    for (const c of clients)
      await msg({
        clientId: c,
        at: await at(addDays(d, -1), '10:00'),
        direction: 'OUT',
        userId: op.id,
      });
    for (let i = 0; i < 2; i += 1) {
      await msg({
        clientId: clients[i]!,
        at: await at(addDays(d, -1), '11:00'),
        direction: 'OUT',
        userId: op.id,
        type: 'CALL',
        durationSec: 20,
      });
    }
    for (const c of clients.slice(0, 6))
      await msg({
        clientId: c,
        at: await at(addDays(d, -2), '10:00'),
        direction: 'OUT',
        userId: op.id,
      });
    await msg({
      clientId: clients[0]!,
      at: await at(addDays(d, -3), '10:00'),
      direction: 'OUT',
      userId: op.id,
    });
    // Bugungi harakat rejaga kirmaydi.
    for (const c of clients)
      await msg({ clientId: c, at: new Date(), direction: 'OUT', userId: op.id });
    const p = await getStaffPlan({ userIds: [op.id], date: d });
    // avgReplies = (10 + 6) / 2 = 8 → ⌈8.8⌉ = 9; avgCalls = (2 + 0) / 2 = 1 → max(3, ⌈1.1⌉) = 3.
    expect(p[op.id]).toEqual({ repliesTarget: 9, callsTarget: 3, avgReplies: 8, avgCalls: 1 });
    const fresh = await createUser({ role: 'OPERATOR' });
    expect((await getStaffPlan({ userIds: [fresh.id], date: d }))[fresh.id]).toEqual({
      repliesTarget: 5,
      callsTarget: 3,
      avgReplies: 0,
      avgCalls: 0,
    });
  });

  it('hisobot bo‘limlari ro‘yxatda; weekCompare faqat dushanba; daily_summary.employees', async () => {
    expect(listReportSections('daily_summary').map((s) => s.sectionKey)).toContain('employees');
    expect(
      listReportSections('morning_plan')
        .map((s) => s.sectionKey)
        .sort(),
    ).toEqual(['plan', 'weekCompare']);
    const op = await createUser({ role: 'OPERATOR', name: 'Vali' });
    expect(await weekCompareSection({ date: '2026-12-15', userId: op.id })).toBeNull(); // seshanba
    const monday = '2026-12-14';
    const c = await dealAt();
    await msg({
      clientId: c.clientId,
      at: await at('2026-12-08', '10:00'),
      direction: 'OUT',
      userId: op.id,
    });
    await msg({
      clientId: c.clientId,
      at: await at('2026-12-01', '10:00'),
      direction: 'OUT',
      userId: op.id,
    });
    await msg({
      clientId: (await dealAt()).clientId,
      at: await at('2026-12-02', '10:00'),
      direction: 'OUT',
      userId: op.id,
    });
    const w = await weekCompareSection({ date: monday, userId: op.id });
    expect(w).toMatchObject({
      lastWeek: { from: '2026-12-07', to: '2026-12-13', repliedClients: 1 },
      prevWeek: { from: '2026-11-30', to: '2026-12-06', repliedClients: 2 },
      changePct: { repliedClients: -50, calls: null },
    });

    const d = addDays(await today(), -1);
    const x = await dealAt({ createdAt: await at(d, '08:00') });
    await msg({ clientId: x.clientId, at: await at(d, '09:00'), direction: 'IN' });
    await msg({ clientId: x.clientId, at: await at(d, '09:20'), direction: 'OUT', userId: op.id });
    await rollupNow();
    const { rollupRebuild } = await import('./rollup.js');
    await rollupRebuild();
    const e = await dailyEmployeesSection({ date: d, segment: 'RETAIL' });
    expect(e.items.find((i) => i.userId === op.id)).toEqual({
      userId: op.id,
      name: 'Vali',
      messages: 1,
      repliedClients: 1,
      avgResponseSec: 1200,
      firstResponses: 1,
      slow15Count: 1,
    });
  });
});

describe('7-modul tinglovchilari', () => {
  it('monitor.alert_raised → monitor.read egalariga MONITOR_ALERT bildirishnomasi', async () => {
    const a = await createAndLogin('ADMIN');
    const op = await createAndLogin('OPERATOR');
    await domainEvents.emit('monitor.alert_raised', {
      checkKey: 'core.db',
      subject: '',
      group: 'core',
      code: 'DB_DOWN',
      params: {},
    });
    await waitFor(
      async () => (await prisma.notification.count({ where: { type: 'MONITOR_ALERT' } })) > 0,
      5000,
    );
    const n = await prisma.notification.findMany({ where: { type: 'MONITOR_ALERT' } });
    expect(n.map((x) => x.userId)).toEqual([a.user.id]);
    expect(n[0]!.data).toMatchObject({ checkKey: 'core.db', code: 'DB_DOWN' });
    expect(op.user.id).not.toBe(a.user.id);
  });

  it('data.job_finished → so‘ragan xodimga DATA_JOB_FINISHED', async () => {
    const u = await createUser({ role: 'OPERATOR' });
    await domainEvents.emit('data.job_finished', {
      jobId: '00000000-0000-7000-8000-000000000001',
      kind: 'EXPORT',
      entity: 'CLIENTS',
      status: 'DONE',
      requestedById: u.id,
    });
    await waitFor(
      async () =>
        (await prisma.notification.count({
          where: { userId: u.id, type: 'DATA_JOB_FINISHED' },
        })) === 1,
      5000,
    );
  });
});
