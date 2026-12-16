import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import {
  courier,
  fakeExternal,
  fakeStaffPort,
  rawDelivery,
  startDeliveryTestWorkers,
} from '../../../test/delivery.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import { seedSales } from '../../../test/sales.js';
import { botActorFor } from '../../lib/botActor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma, queryStats } from '../../lib/prisma.js';
import { listReportSections } from '../../lib/registries.js';
import { getPayrollSource } from '../../lib/staff.js';
import { addListedWork, addFreeWork } from '../master/master.bot.service.js';
import { getMyCash } from './delivery.bot.service.js';
import {
  countOnRoute,
  getCourierDaySummary,
  getCourierEarnings,
  getCouriersOverview,
  getDailyDigest,
} from './earnings.service.js';
import { today } from './common.js';

/** 8-modul: naqd nazorati, ish haqi va jamlanmalar (8.4.7, 8.5, 8.8, 8.17). */

let workers: Worker[] = [];
beforeAll(() => {
  workers = startDeliveryTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
const cleanups: Array<() => void> = [];
beforeEach(async () => {
  await seedSales();
});
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

describe('Naqd (8.5)', () => {
  it("qoldiq = olingan naqd − topshirilgan; o'chirilsa qaytadi; manfiy bo'la oladi", async () => {
    const admin = await createAndLogin('ADMIN');
    const c = await courier();
    const ext = fakeExternal();
    cleanups.push(ext.reset);
    await rawDelivery({
      courierId: c.id,
      createdById: admin.user.id,
      status: 'DELIVERED',
      cashToCollectUzs: '300000',
      cashCollectedUzs: '300000',
    });
    await rawDelivery({
      courierId: c.id,
      createdById: admin.user.id,
      status: 'DELIVERED',
      cashToCollectUzs: '200000',
      cashCollectedUzs: '150000',
    });
    // Qaytgan va yo'ldagi naqdga kirmaydi.
    await rawDelivery({ courierId: c.id, createdById: admin.user.id, status: 'RETURNED' });
    await rawDelivery({ courierId: c.id, createdById: admin.user.id, cashToCollectUzs: '999000' });
    const t = bearer(admin.accessToken);
    const g = await api().get(`/api/v1/couriers/${c.id}/cash`).set(t);
    expect(g.body).toMatchObject({
      cashOnHandUzs: '450000.00',
      collectedTotalUzs: '450000.00',
      handedTotalUzs: '0.00',
      handovers: [],
    });
    const h1 = await api()
      .post(`/api/v1/couriers/${c.id}/cash-handovers`)
      .set(t)
      .send({ amountUzs: '400000', note: 'kassaga' });
    expect(h1.status).toBe(201);
    expect(h1.body.cashOnHandUzs).toBe('50000.00');
    const h2 = await api()
      .post(`/api/v1/couriers/${c.id}/cash-handovers`)
      .set(t)
      .send({ amountUzs: '100000' });
    expect(h2.body.cashOnHandUzs).toBe('-50000.00');
    const g2 = await api().get(`/api/v1/couriers/${c.id}/cash`).set(t);
    expect(g2.body).toMatchObject({ cashOnHandUzs: '-50000.00', handedTotalUzs: '500000.00' });
    expect(g2.body.handovers[0]).toMatchObject({
      amountUzs: '100000.00',
      receivedBy: { id: admin.user.id },
    });
    const del = await api().delete(`/api/v1/cash-handovers/${h2.body.handover.id}`).set(t);
    expect(del.status).toBe(200);
    expect(del.body.cashOnHandUzs).toBe('50000.00');
    const del2 = await api().delete(`/api/v1/cash-handovers/${h2.body.handover.id}`).set(t);
    expect(del2.status).toBe(404);
    expect(await prisma.auditLog.count({ where: { action: 'courier.cash_handover_delete' } })).toBe(
      1,
    );
    expect(await prisma.auditLog.count({ where: { action: 'courier.cash_receive' } })).toBe(2);
    const bot = await getMyCash(botActorFor(c));
    expect(bot.cashOnHandUzs).toBe('50000.00');
    expect(bot.lastHandovers).toHaveLength(1);
    await waitFor(
      () =>
        ext.sent.filter((m) => m.userId === c.id && m.msg.code.startsWith('courier.cash'))
          .length === 3,
    );
    expect(
      ext.sent.find((m) => m.msg.code === 'courier.cash_handover_deleted')!.msg.params,
    ).toMatchObject({
      amountUzs: '100000.00',
      cashOnHandUzs: '50000.00',
    });
  });

  it("ikki admin bir vaqtda summasiz «qabul qildim» → bittasi o'tadi, ikkinchisi 400 CASH_AMOUNT_REQUIRED", async () => {
    const a1 = await createAndLogin('ADMIN');
    const a2 = await createAndLogin('ADMIN');
    const c = await courier();
    await rawDelivery({
      courierId: c.id,
      createdById: a1.user.id,
      status: 'DELIVERED',
      cashToCollectUzs: '500000',
      cashCollectedUzs: '500000',
    });
    const rs = await Promise.all(
      [a1, a2].map((a) =>
        api().post(`/api/v1/couriers/${c.id}/cash-handovers`).set(bearer(a.accessToken)).send({}),
      ),
    );
    expect(rs.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(rs.find((r) => r.status === 400)!.body.error.code).toBe('CASH_AMOUNT_REQUIRED');
    expect(rs.find((r) => r.status === 201)!.body).toMatchObject({
      handover: { amountUzs: '500000.00' },
      cashOnHandUzs: '0.00',
    });
    const sum = await prisma.courierCashHandover.aggregate({ _sum: { amountUzs: true } });
    expect(sum._sum.amountUzs!.toString()).toBe('500000');
  });

  it("noto'g'ri kuryer → 404; summa 0 → 400", async () => {
    const a = await createAndLogin('ADMIN');
    const op = await createUser({ role: 'OPERATOR' });
    const r = await api()
      .post(`/api/v1/couriers/${op.id}/cash-handovers`)
      .set(bearer(a.accessToken))
      .send({ amountUzs: '10' });
    expect(r.status).toBe(404);
    const c = await courier();
    const z = await api()
      .post(`/api/v1/couriers/${c.id}/cash-handovers`)
      .set(bearer(a.accessToken))
      .send({ amountUzs: '0' });
    expect(z.status).toBe(400);
  });
});

describe('Ish haqi va jamlanmalar (8.4.7, 8.8.3)', () => {
  it('getCourierEarnings: 10 yetkazildi (20 000) + 2 qaytdi (50%) → 220 000; oy chegarasi Asia/Tashkent', async () => {
    const a = await createUser({ role: 'ADMIN' });
    const c = await courier();
    const base = { courierId: c.id, createdById: a.id };
    for (let i = 0; i < 10; i++) {
      await rawDelivery({
        ...base,
        status: 'DELIVERED',
        zonePriceUzs: '20000',
        feeUzs: '20000',
        closedAt: new Date(`2026-12-${String(10 + i).padStart(2, '0')}T08:00:00Z`),
      });
    }
    for (let i = 0; i < 2; i++) {
      await rawDelivery({
        ...base,
        status: 'RETURNED',
        zonePriceUzs: '20000',
        feeUzs: '10000',
        closedAt: new Date('2026-12-05T08:00:00Z'),
      });
    }
    // 31-dekabr 23:30 Toshkent (18:30 UTC) → dekabr; 1-yanvar 00:30 (19:30 UTC) → yanvar.
    await rawDelivery({
      ...base,
      status: 'DELIVERED',
      zonePriceUzs: '20000',
      feeUzs: '20000',
      closedAt: new Date('2026-12-31T18:30:00Z'),
    });
    await rawDelivery({
      ...base,
      status: 'DELIVERED',
      zonePriceUzs: '20000',
      feeUzs: '20000',
      closedAt: new Date('2026-12-31T19:30:00Z'),
    });
    // 1-dekabr 00:10 Toshkent (30-noyabr 19:10 UTC) → dekabr.
    await rawDelivery({
      ...base,
      status: 'RETURNED',
      zonePriceUzs: '20000',
      feeUzs: '10000',
      closedAt: new Date('2026-11-30T19:10:00Z'),
    });
    await rawDelivery({ ...base, status: 'CANCELLED' });
    await rawDelivery({ ...base });
    const e = await getCourierEarnings(c.id, '2026-12');
    expect(e).toMatchObject({
      deliveredCount: 11,
      deliveredFeeUzs: '220000.00',
      returnedCount: 3,
      returnedFeeUzs: '30000.00',
      feeTotalUzs: '250000.00',
    });
    expect(e.items).toHaveLength(14);
    const jan = await getCourierEarnings(c.id, '2027-01');
    expect(jan.feeTotalUzs).toBe('20000.00');
    const nov = await getCourierEarnings(c.id, '2026-11');
    expect(nov.feeTotalUzs).toBe('0.00');
  });

  it('aniq misol: 10 × 20 000 + 2 × round(20 000 × 50%) = 220 000 (getMonthWorks ham)', async () => {
    const a = await createUser({ role: 'ADMIN' });
    const c = await courier('Aziz');
    const month = (await today()).slice(0, 7);
    for (let i = 0; i < 10; i++)
      await rawDelivery({
        courierId: c.id,
        createdById: a.id,
        status: 'DELIVERED',
        feeUzs: '20000',
      });
    for (let i = 0; i < 2; i++)
      await rawDelivery({
        courierId: c.id,
        createdById: a.id,
        status: 'RETURNED',
        feeUzs: '10000',
      });
    expect((await getCourierEarnings(c.id, month)).feeTotalUzs).toBe('220000.00');
    const m = await createUser({ role: 'MASTER' });
    const svc = await prisma.masterService.create({
      data: { name: 'Kolodka', priceUzs: '50000', position: 0 },
    });
    const mb = botActorFor(m);
    await addListedWork(mb, svc.id);
    await addListedWork(mb, svc.id);
    await addFreeWork(mb, { title: 'Disk', amountUzs: '30000' });
    const src = getPayrollSource('WORKS')!;
    const w = await src.getMonthWorks({ userIds: [c.id, m.id, a.id], month });
    expect(w[c.id]!.totalUzs.toString()).toBe('220000');
    expect(w[c.id]!.pendingUzs.toString()).toBe('0');
    expect(w[c.id]!.items).toHaveLength(12);
    expect(w[c.id]!.items[0]!.title).toMatch(/^#[A-Z0-9]{5} ·/);
    expect(w[m.id]!.totalUzs.toString()).toBe('100000');
    expect(w[m.id]!.pendingUzs.toString()).toBe('30000');
    expect(w[m.id]!.pendingCount).toBe(1);
    expect(w[a.id]).toBeUndefined();
  });

  it("getCourierDaySummary, getDailyDigest, countOnRoute va hisobot bo'limlari bugungi sonlarni qaytaradi", async () => {
    const a = await createUser({ role: 'ADMIN' });
    const c = await courier('Aziz');
    await rawDelivery({
      courierId: c.id,
      createdById: a.id,
      status: 'DELIVERED',
      feeUzs: '30000',
      cashCollectedUzs: '100000',
      cashToCollectUzs: '100000',
    });
    await rawDelivery({ courierId: c.id, createdById: a.id, status: 'RETURNED', feeUzs: '15000' });
    await rawDelivery({ courierId: c.id, createdById: a.id });
    await rawDelivery({
      courierId: c.id,
      createdById: a.id,
      status: 'DELIVERED',
      feeUzs: '30000',
      closedAt: new Date(Date.now() - 3 * 86400_000),
    });
    const d = await today();
    expect(await getCourierDaySummary(c.id, d)).toEqual({
      deliveredCount: 1,
      returnedCount: 1,
      feeUzs: '45000.00',
      onRouteCount: 1,
      cashOnHandUzs: '100000.00',
    });
    const dig = await getDailyDigest(d);
    expect(dig.couriers).toEqual([
      {
        userId: c.id,
        name: 'Aziz',
        deliveredCount: 1,
        returnedCount: 1,
        feeUzs: '45000.00',
        cashOnHandUzs: '100000.00',
      },
    ]);
    expect(dig.onRouteCount).toBe(1);
    expect(dig.masters).toEqual([]);
    expect(await countOnRoute()).toBe(1);
    const section = (r: 'daily_summary' | 'team_digest', k: string) =>
      listReportSections(r)
        .find((x) => x.sectionKey === k)!
        .provider({ date: d });
    expect(await section('daily_summary', 'couriers')).toMatchObject({ onRouteCount: 1 });
    expect(await section('daily_summary', 'masters')).toBeNull();
    expect(await section('team_digest', 'couriersOnRoad')).toEqual({ onRouteCount: 1 });
  });
});

describe('Kuryerlar sahifasi (8.8.1)', () => {
  it("optom menejer faqat optom sonlarini ko'radi, lekin qo'ldagi pul umumiy; davomat 5-modul portidan", async () => {
    const port = fakeStaffPort();
    cleanups.push(port.reset);
    const a = await createUser({ role: 'ADMIN' });
    const c = await courier('Aziz');
    const off = await createUser({ role: 'COURIER', isActive: false });
    await createUser({ role: 'COURIER', isActive: false });
    await rawDelivery({
      courierId: c.id,
      createdById: a.id,
      segment: 'RETAIL',
      status: 'DELIVERED',
      cashCollectedUzs: '200000',
      cashToCollectUzs: '200000',
    });
    await rawDelivery({
      courierId: c.id,
      createdById: a.id,
      segment: 'WHOLESALE',
      status: 'DELIVERED',
      cashCollectedUzs: '300000',
      cashToCollectUzs: '300000',
    });
    await rawDelivery({ courierId: c.id, createdById: a.id, segment: 'WHOLESALE' });
    await rawDelivery({ courierId: off.id, createdById: a.id, segment: 'WHOLESALE' });
    const wm = await createAndLogin('WHOLESALE_MANAGER');
    const r = await api().get('/api/v1/couriers/overview').set(bearer(wm.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.metrics).toEqual({
      onRoute: 2,
      deliveredToday: 1,
      returnedToday: 0,
      cashOnHandTotalUzs: '500000.00',
    });
    const aziz = r.body.couriers.find((x: { id: string }) => x.id === c.id);
    expect(aziz).toMatchObject({
      onRouteCount: 1,
      deliveredToday: 1,
      cashOnHandUzs: '500000.00',
      isActive: true,
      botLinked: false,
      attendance: { state: 'AT_WORK' },
    });
    // Faol bo'lmagan kuryer faqat yo'ldagi yozuvi bo'lsa chiqadi.
    expect(r.body.couriers.map((x: { id: string }) => x.id).sort()).toEqual([c.id, off.id].sort());
    const ret = await getCouriersOverview(actorFor(a, 'RETAIL'));
    expect(ret.metrics).toMatchObject({
      onRoute: 0,
      deliveredToday: 1,
      cashOnHandTotalUzs: '500000.00',
    });
    // Dona segmentida faol bo'lmagan kuryerning yo'ldagi yozuvi yo'q → chiqmaydi.
    expect(ret.couriers.map((x) => x.id)).toEqual([c.id]);
  });

  it("kuryer yo'q → couriers: []; so'rovlar soni kuryerlar soniga bog'liq emas (N+1 yo'q)", async () => {
    const a = await createUser({ role: 'ADMIN' });
    expect((await getCouriersOverview(actorFor(a))).couriers).toEqual([]);
    const count = async () => {
      queryStats.count = 0;
      await getCouriersOverview(actorFor(a));
      return queryStats.count;
    };
    await courier();
    const one = await count();
    for (let i = 0; i < 20; i++) {
      const c = await courier();
      await rawDelivery({
        courierId: c.id,
        createdById: a.id,
        status: 'DELIVERED',
        cashCollectedUzs: '1000',
      });
    }
    expect(await count()).toBe(one);
  });

  it('100 kuryer va 100 000 yetkazishda overview 200 ms dan tez', async () => {
    const a = await createUser({ role: 'ADMIN' });
    const z = await prisma.deliveryZone.create({
      data: { name: 'Z', priceUzs: '20000', position: 0 },
    });
    await prisma.$executeRaw`
      INSERT INTO "User" (id, login, name, role, "passwordHash", "isActive", "updatedAt")
      SELECT gen_random_uuid(), 'k' || g, 'Kuryer ' || g, 'COURIER', 'x', true, now()
      FROM generate_series(1, 100) g`;
    await prisma.$executeRaw`
      INSERT INTO "Delivery" (id, code, "orderId", "orderLabel", "clientId", segment, status, "courierId",
        "zoneId", "zoneName", "zonePriceUzs", phone, "addressText", "itemsSnapshot", "cashToCollectUzs",
        "cashCollectedUzs", "feeUzs", "createdById", "createdAt", "closedAt", "closedVia", "closedById")
      SELECT gen_random_uuid(), lpad(to_hex(g), 5, 'A'), gen_random_uuid(), '#' || g, gen_random_uuid(),
        (CASE WHEN g % 3 = 0 THEN 'WHOLESALE' ELSE 'RETAIL' END)::"Segment",
        (CASE WHEN g % 50 = 0 THEN 'ON_ROUTE' ELSE 'DELIVERED' END)::"DeliveryStatus",
        u.id, ${z.id}::uuid, 'Z', 20000, '+998901234567', 'M', '[]', 50000,
        CASE WHEN g % 50 = 0 THEN NULL ELSE 50000 END, CASE WHEN g % 50 = 0 THEN NULL ELSE 20000 END,
        ${a.id}::uuid, now() - (g || ' minutes')::interval,
        CASE WHEN g % 50 = 0 THEN NULL ELSE now() - (g || ' minutes')::interval END,
        CASE WHEN g % 50 = 0 THEN NULL ELSE 'CRM'::"CloseVia" END,
        CASE WHEN g % 50 = 0 THEN NULL ELSE ${a.id}::uuid END
      FROM generate_series(1, 100000) g
      JOIN LATERAL (SELECT id FROM "User" WHERE role = 'COURIER' ORDER BY id OFFSET (g % 100) LIMIT 1) u ON true`;
    await prisma.$executeRaw`ANALYZE "Delivery"`;
    const actor = actorFor(a);
    await getCouriersOverview(actor);
    const times: number[] = [];
    for (let i = 0; i < 7; i++) {
      const t0 = performance.now();
      const r = await getCouriersOverview(actor);
      times.push(performance.now() - t0);
      expect(r.couriers).toHaveLength(100);
    }
    times.sort((x, y) => x - y);
    expect(times[3]!).toBeLessThan(200);
  }, 120_000);
});

describe('payroll.work_changed (8.11)', () => {
  it('usta ishi yaratilganda hodisa ish oyi bilan chiqadi', async () => {
    const changed: Array<{ userId: string; month: string }> = [];
    cleanups.push(domainEvents.on('payroll.work_changed', (p) => void changed.push(p)));
    const m = await createUser({ role: 'MASTER' });
    await addFreeWork(botActorFor(m), { title: 'Disk', amountUzs: '30000' });
    await waitFor(() => changed.length === 1);
    expect(changed[0]).toEqual({ userId: m.id, month: (await today()).slice(0, 7) });
  });
});
