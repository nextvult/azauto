import { parseFreeWorkText, parseMoneyInput } from '@azauto/shared';
import type { Worker } from 'bullmq';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fakeStaffPort, startDeliveryTestWorkers } from '../../../test/delivery.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import { seedSales } from '../../../test/sales.js';
import { botActorFor } from '../../lib/botActor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { today } from '../delivery/common.js';
import { addFreeWork, addListedWork, getMyWorkToday, listServices } from './master.bot.service.js';
import { getMasterDaySummary, getMasterEarnings } from './master.service.js';

/** 8-modul: usta xizmatlari va ishlari (8.7, 8.8.2, 8.17). */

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

async function services(
  token: string,
  list: Array<{ id?: string; name: string; priceUzs: string }>,
) {
  const r = await api().put('/api/v1/master-services').set(bearer(token)).send({ services: list });
  expect(r.status).toBe(200);
  return r.body.items as Array<{ id: string; name: string; priceUzs: string }>;
}

describe('Bot matnlari (8.6, 8.7.4)', () => {
  it('parseFreeWorkText qoidalari', () => {
    expect(parseFreeWorkText('Old kolodka almashtirish 50000')).toEqual({
      title: 'Old kolodka almashtirish',
      amountUzs: '50000',
    });
    expect(parseFreeWorkText('Old kolodka 50 000')).toEqual({
      title: 'Old kolodka',
      amountUzs: '50000',
    });
    expect(parseFreeWorkText('Old kolodka 50,000')).toEqual({
      title: 'Old kolodka',
      amountUzs: '50000',
    });
    expect(parseFreeWorkText('Disk 1.250.000')).toEqual({ title: 'Disk', amountUzs: '1250000' });
    expect(parseFreeWorkText('Old kolodka 50.5')).toBeNull();
    expect(parseFreeWorkText('summasiz matn')).toBeNull();
    expect(parseFreeWorkText('0')).toBeNull();
    expect(parseFreeWorkText('Ish 0')).toBeNull();
    expect(parseFreeWorkText(`${'a'.repeat(201)} 5000`)).toBeNull();
  });

  it('parseMoneyInput qoidalari', () => {
    expect(parseMoneyInput('150 000')).toBe('150000');
    expect(parseMoneyInput('150,000')).toBe('150000');
    expect(parseMoneyInput('150.000')).toBe('150000');
    expect(parseMoneyInput('0')).toBe('0');
    expect(parseMoneyInput('150k')).toBeNull();
    expect(parseMoneyInput('1 000 000 000')).toBeNull();
    expect(parseMoneyInput('')).toBeNull();
  });
});

describe('Xizmatlar (8.7.1)', () => {
  it("bo'sh ro'yxat → listServices bo'sh; PUT nomsiz qatorni tashlaydi, o'chirish yumshoq, audit", async () => {
    const a = await createAndLogin('ADMIN');
    expect(await listServices()).toEqual([]);
    const list = await services(a.accessToken, [
      { name: 'Kolodka almashtirish', priceUzs: '50000' },
      { name: '  ', priceUzs: '1000' },
      { name: 'Disk', priceUzs: '80000' },
    ]);
    expect(list.map((s) => s.name)).toEqual(['Kolodka almashtirish', 'Disk']);
    const list2 = await services(a.accessToken, [
      { id: list[1]!.id, name: "Disk yo'nish", priceUzs: '90000' },
    ]);
    expect(list2).toEqual([{ id: list[1]!.id, name: "Disk yo'nish", priceUzs: '90000.00' }]);
    expect(await prisma.masterService.count({ where: { isDeleted: true } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'master_services.update' } })).toBe(2);
    const op = await createAndLogin('OPERATOR');
    const g = await api().get('/api/v1/master-services').set(bearer(op.accessToken));
    expect(g.status).toBe(200);
    expect(g.body.items).toHaveLength(1);
    const z = await api()
      .put('/api/v1/master-services')
      .set(bearer(a.accessToken))
      .send({ services: [{ name: 'X', priceUzs: '0' }] });
    expect(z.status).toBe(400);
  });
});

describe('Ish yozuvi (8.7.2, 8.7.3)', () => {
  it("ro'yxatdan ish darhol APPROVED; botdagi erkin ish PENDING va oylikka kirmaydi; tasdiqlangach kiradi", async () => {
    const port = fakeStaffPort();
    cleanups.push(port.reset);
    const a = await createAndLogin('ADMIN');
    const [svc] = await services(a.accessToken, [{ name: 'Kolodka', priceUzs: '50000' }]);
    const m = await createUser({ role: 'MASTER', name: 'Usta Ali' });
    const bot = botActorFor(m);
    const r1 = await addListedWork(bot, svc!.id);
    expect(r1.work).toMatchObject({
      kind: 'LISTED',
      status: 'APPROVED',
      amountUzs: '50000.00',
      title: 'Kolodka',
      createdVia: 'BOT',
    });
    expect(r1.today).toEqual({
      count: 1,
      approvedSumUzs: '50000.00',
      pendingCount: 0,
      pendingSumUzs: '0.00',
    });
    const r2 = await addFreeWork(bot, { title: "Disk yo'nish", amountUzs: '30000' });
    expect(r2.work.status).toBe('PENDING');
    expect(r2.today).toEqual({
      count: 2,
      approvedSumUzs: '50000.00',
      pendingCount: 1,
      pendingSumUzs: '30000.00',
    });
    const month = (await today()).slice(0, 7);
    expect(await getMasterEarnings(m.id, month)).toMatchObject({
      approvedCount: 1,
      approvedSumUzs: '50000.00',
      pendingCount: 1,
      pendingSumUzs: '30000.00',
      totalUzs: '50000.00',
    });
    // `masterWorks.manage` egalariga bildirishnoma.
    await waitFor(async () =>
      (await prisma.notification.findMany({ where: { type: 'MASTER_WORK_PENDING' } })).some(
        (n) => n.userId === a.user.id,
      ),
    );
    const ap = await api()
      .post(`/api/v1/master-works/${r2.work.id}/approve`)
      .set(bearer(a.accessToken));
    expect(ap.status).toBe(200);
    expect(ap.body).toMatchObject({ status: 'APPROVED', approvedById: a.user.id });
    expect((await getMasterEarnings(m.id, month)).totalUzs).toBe('80000.00');
    const again = await api()
      .post(`/api/v1/master-works/${r2.work.id}/approve`)
      .set(bearer(a.accessToken));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('MASTER_WORK_INVALID_STATE');
    expect(port.activity.filter((x) => x.source === 'masterBot')).toHaveLength(2);
    const t = await getMyWorkToday(bot);
    expect(t.works.map((w) => w.title)).toEqual(['Kolodka', "Disk yo'nish"]);
    expect(await getMasterDaySummary(m.id, await today())).toEqual({
      worksCount: 2,
      approvedSumUzs: '80000.00',
      pendingCount: 0,
      pendingSumUzs: '0.00',
    });
  });

  it("tasdiqlangan ish workedAt oyiga tushadi; admin qo'shgan erkin ish APPROVED; kelajak sana 400", async () => {
    const a = await createAndLogin('ADMIN');
    const m = await createUser({ role: 'MASTER' });
    const t = bearer(a.accessToken);
    const r = await api().post('/api/v1/master-works').set(t).send({
      masterId: m.id,
      title: 'Disk',
      amountUzs: '40000',
      workedAt: '2026-11-30T19:30:00Z',
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'APPROVED', kind: 'FREE', createdVia: 'CRM' });
    // 30-noyabr 19:30 UTC = 1-dekabr 00:30 Toshkent.
    expect((await getMasterEarnings(m.id, '2026-12')).totalUzs).toBe('40000.00');
    expect((await getMasterEarnings(m.id, '2026-11')).totalUzs).toBe('0.00');
    const fut = await api()
      .post('/api/v1/master-works')
      .set(t)
      .send({
        masterId: m.id,
        title: 'Disk',
        amountUzs: '1',
        workedAt: new Date(Date.now() + 86400_000).toISOString(),
      });
    expect(fut.body.error.code).toBe('MASTER_WORK_DATE_INVALID');
    const noTitle = await api()
      .post('/api/v1/master-works')
      .set(t)
      .send({ masterId: m.id, workedAt: new Date().toISOString() });
    expect(noTitle.status).toBe(400);
    const op = await createUser({ role: 'OPERATOR' });
    const bad = await api()
      .post('/api/v1/master-works')
      .set(t)
      .send({ masterId: op.id, title: 'X', amountUzs: '1', workedAt: new Date().toISOString() });
    expect(bad.body.error.code).toBe('MASTER_INVALID');
    const [svc] = await services(a.accessToken, [{ name: 'Kolodka', priceUzs: '50000' }]);
    const listed = await api().post('/api/v1/master-works').set(t).send({
      masterId: m.id,
      serviceId: svc!.id,
      amountUzs: '45000',
      workedAt: new Date().toISOString(),
    });
    expect(listed.body).toMatchObject({ kind: 'LISTED', title: 'Kolodka', amountUzs: '45000.00' });
    const auto = await api()
      .post('/api/v1/master-works')
      .set(t)
      .send({ masterId: m.id, serviceId: svc!.id, workedAt: new Date().toISOString() });
    expect(auto.body.amountUzs).toBe('50000.00');
  });

  it('bir xil sourceKey bilan ikki marta (parallel ham) → bitta ish', async () => {
    const a = await createAndLogin('ADMIN');
    const [svc] = await services(a.accessToken, [{ name: 'Kolodka', priceUzs: '50000' }]);
    const bot = botActorFor(await createUser({ role: 'MASTER' }));
    const rs = await Promise.all([
      addListedWork(bot, svc!.id, { sourceKey: 'cb-1' }),
      addListedWork(bot, svc!.id, { sourceKey: 'cb-1' }),
      addListedWork(bot, svc!.id, { sourceKey: 'cb-1' }),
    ]);
    expect(new Set(rs.map((r) => r.work.id)).size).toBe(1);
    await addListedWork(bot, svc!.id, { sourceKey: 'cb-1' });
    expect(await prisma.masterWork.count()).toBe(1);
    await addFreeWork(bot, { title: 'X', amountUzs: '100' }, { sourceKey: 'cb-2' });
    await addFreeWork(bot, { title: 'X', amountUzs: '100' }, { sourceKey: 'cb-2' });
    expect(await prisma.masterWork.count()).toBe(2);
  });

  it("o'chirish yumshoq, audit va payroll.work_changed; o'chirilgan ish oylikka kirmaydi", async () => {
    const a = await createAndLogin('ADMIN');
    const m = await createUser({ role: 'MASTER' });
    const changed: Array<{ userId: string; month: string }> = [];
    cleanups.push(domainEvents.on('payroll.work_changed', (p) => void changed.push(p)));
    const w = await addFreeWork(botActorFor(m), { title: 'Disk', amountUzs: '30000' });
    await api().post(`/api/v1/master-works/${w.work.id}/approve`).set(bearer(a.accessToken));
    const d = await api().delete(`/api/v1/master-works/${w.work.id}`).set(bearer(a.accessToken));
    expect(d.status).toBe(204);
    expect(
      (await api().delete(`/api/v1/master-works/${w.work.id}`).set(bearer(a.accessToken))).status,
    ).toBe(404);
    await waitFor(() => changed.length === 3);
    expect(new Set(changed.map((c) => c.userId))).toEqual(new Set([m.id]));
    expect((await getMasterEarnings(m.id, (await today()).slice(0, 7))).items).toEqual([]);
    expect(await prisma.auditLog.count({ where: { action: 'master_work.delete' } })).toBe(1);
  });

  it("master.self'siz actor → 403; faolsizlantirilgan usta → MASTER_INVALID", async () => {
    const courier = botActorFor(await createUser({ role: 'COURIER' }));
    await expect(addFreeWork(courier, { title: 'X', amountUzs: '1' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(getMyWorkToday(courier)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const m = await createUser({ role: 'MASTER', isActive: false });
    await expect(addFreeWork(botActorFor(m), { title: 'X', amountUzs: '1' })).rejects.toMatchObject(
      { code: 'MASTER_INVALID' },
    );
    await expect(
      addFreeWork(botActorFor(await createUser({ role: 'MASTER' })), { title: '', amountUzs: '1' }),
    ).rejects.toMatchObject({
      code: 'MASTER_WORK_TEXT_INVALID',
    });
  });
});

describe('Usta ishlari sahifasi (8.8.2)', () => {
  it("overview va ro'yxat; admin bo'lmagan xodim masterWorks.read yo'llariga 403", async () => {
    const a = await createAndLogin('ADMIN');
    const m = await createUser({ role: 'MASTER', name: 'Ali' });
    await createUser({ role: 'MASTER', isActive: false });
    const bot = botActorFor(m);
    const [svc] = await services(a.accessToken, [{ name: 'Kolodka', priceUzs: '50000' }]);
    await addListedWork(bot, svc!.id);
    await addFreeWork(bot, { title: 'Disk', amountUzs: '30000' });
    const t = bearer(a.accessToken);
    const o = await api().get('/api/v1/masters/overview').set(t);
    expect(o.status).toBe(200);
    expect(o.body.masters).toEqual([
      {
        id: m.id,
        name: 'Ali',
        todayCount: 2,
        todaySumUzs: '80000.00',
        monthApprovedCount: 1,
        monthApprovedSumUzs: '50000.00',
        pendingCount: 1,
        pendingSumUzs: '30000.00',
      },
    ]);
    const l = await api()
      .get(`/api/v1/master-works?masterId=${m.id}&status=PENDING&date=${await today()}`)
      .set(t);
    expect(l.body.items).toHaveLength(1);
    expect(l.body.items[0]).toMatchObject({ title: 'Disk', master: { id: m.id, name: 'Ali' } });
    const p1 = await api().get('/api/v1/master-works?limit=1').set(t);
    const p2 = await api().get(`/api/v1/master-works?limit=1&cursor=${p1.body.nextCursor}`).set(t);
    expect(p2.body.items).toHaveLength(1);
    expect(p2.body.items[0].id).not.toBe(p1.body.items[0].id);
    for (const role of ['OPERATOR', 'WHOLESALE_MANAGER'] as const) {
      const u = await createAndLogin(role);
      expect((await api().get('/api/v1/masters/overview').set(bearer(u.accessToken))).status).toBe(
        403,
      );
      expect((await api().get('/api/v1/master-works').set(bearer(u.accessToken))).status).toBe(403);
    }
    // Faol usta yo'q → masters: [].
    await prisma.user.update({ where: { id: m.id }, data: { isActive: false } });
    expect((await api().get('/api/v1/masters/overview').set(t)).body.masters).toEqual([]);
  });
});
