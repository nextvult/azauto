import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { lead, seedCrm } from '../../../test/crm.js';
import { api, bearer, createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
import {
  at,
  dayOffset,
  loginAs,
  resetStaff,
  schedule,
  setSettings,
  staffUser,
  todayLocal,
} from '../../../test/staff.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { prisma, queryStats } from '../../lib/prisma.js';
import { resetShiftProvider, shift } from '../../lib/shift.js';
import { runRoundRobin } from '../distribution/distribution.service.js';
import { computeMonths } from './attendance.service.js';
import { clock } from './common.js';
import { ScheduleCache, scheduleCache } from './schedule.cache.js';
import {
  cancelDayOff,
  filterOnShift,
  getUpcomingDaysOff,
  getWorkDay,
  isOnShift,
  listDayOffOptions,
  putSchedule,
  setDayOff,
  syncEmployment,
} from './schedule.service.js';

beforeEach(resetStaff);
afterEach(resetShiftProvider);

const base = {
  startTime: '09:00',
  endTime: '19:00',
  dailyNormMinutes: null,
  salaryUzs: '6000000',
  weeklyDaysOff: [7],
};

describe('ish jadvali (5.3)', () => {
  it("jadval 12-15 dan o'zgarsa, 12-01…12-14 eski vaqt bilan; me'yor null → 540", async () => {
    const op = await staffUser('OPERATOR', { validFrom: '2026-11-01' });
    const admin = actorFor(await createUser({ role: 'ADMIN' }));
    await putSchedule(
      op.id,
      { ...base, startTime: '10:00', endTime: '18:00', validFrom: '2026-12-15', version: 1 },
      admin,
    );
    scheduleCache.invalidateLocal();
    const old = await getWorkDay(op.id, '2026-12-14');
    const neu = await getWorkDay(op.id, '2026-12-15');
    expect(old.start).toEqual(at('2026-12-14', '09:00'));
    expect(old.dailyNormMinutes).toBe(540);
    expect(neu.start).toEqual(at('2026-12-15', '10:00'));
    expect(neu.end).toEqual(at('2026-12-15', '18:00'));
    expect(neu.dailyNormMinutes).toBe(420);
    // Haftalik dam olish (yakshanba) yangi versiyadan.
    expect((await getWorkDay(op.id, '2026-12-20')).dayOffSource).toBe('WEEKLY');
    expect((await getWorkDay(op.id, '2026-12-13')).isDayOff).toBe(false);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'schedule.update' } });
    expect(audit.entityId).toBeTruthy();
  });

  it('API: startTime ≥ endTime → 400 SCHEDULE_INVALID; admin → 400 SCHEDULE_USER_INVALID; eski versiya → 409', async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await staffUser('OPERATOR');
    let r = await api()
      .put(`/api/v1/schedules/${op.id}`)
      .set(bearer(admin.accessToken))
      .send({ ...base, startTime: '19:00', endTime: '09:00', version: 1 });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('SCHEDULE_INVALID');
    r = await api()
      .put(`/api/v1/schedules/${admin.userId}`)
      .set(bearer(admin.accessToken))
      .send({ ...base, version: 0 });
    expect(r.body.error.code).toBe('SCHEDULE_USER_INVALID');
    r = await api()
      .put(`/api/v1/schedules/${op.id}`)
      .set(bearer(admin.accessToken))
      .send({ ...base, startTime: '25:00', version: 1 });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
    r = await api()
      .put(`/api/v1/schedules/${op.id}`)
      .set(bearer(admin.accessToken))
      .send({ ...base, version: 1 });
    expect(r.status).toBe(200);
    expect(r.body.current).toMatchObject({
      startTime: '09:00',
      salaryUzs: '6000000.00',
      version: 2,
    });
    r = await api()
      .put(`/api/v1/schedules/${op.id}`)
      .set(bearer(admin.accessToken))
      .send({ ...base, version: 1 });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('CONFLICT');
  });

  it("operator: GET /schedules hammaniki, oklad faqat o'ziniki; PUT → 403", async () => {
    const me = await staffUser('OPERATOR', { salaryUzs: '5000000' });
    const other = await staffUser('OPERATOR', { salaryUzs: '7000000' });
    await staffUser('MASTER', { salaryUzs: '1000000' });
    const s = await loginAs(me.login);
    const r = await api().get('/api/v1/schedules').set(bearer(s.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(3);
    const mine = r.body.items.find((i: { userId: string }) => i.userId === me.id);
    const theirs = r.body.items.find((i: { userId: string }) => i.userId === other.id);
    expect(mine.schedule.salaryUzs).toBe('5000000.00');
    expect('salaryUzs' in theirs.schedule).toBe(false);
    const one = await api().get(`/api/v1/schedules/${other.id}`).set(bearer(s.accessToken));
    expect(one.status).toBe(200);
    expect('salaryUzs' in one.body.current).toBe(false);
    expect(one.body.versions).toBeUndefined();
    const put = await api()
      .put(`/api/v1/schedules/${me.id}`)
      .set(bearer(s.accessToken))
      .send({ ...base, version: 1 });
    expect(put.status).toBe(403);
    const bad = await api().get('/api/v1/schedules/abc').set(bearer(s.accessToken));
    expect(bad.status).toBe(400);
  });

  it("5.3.3: yaratish, faolsizlantirish, qayta yoqish — versiyalar; hodisa qayta kelsa o'zgarmaydi", async () => {
    const u = await createUser({ role: 'OPERATOR' });
    await syncEmployment(u.id);
    let rows = await prisma.workScheduleVersion.findMany({ where: { userId: u.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ active: true, startTime: '09:00', endTime: '19:00' });
    await prisma.workScheduleVersion.update({
      where: { id: rows[0]!.id },
      data: { validFrom: new Date(`${dayOffset(-10)}T00:00:00Z`), salaryUzs: '4000000' },
    });
    await prisma.user.update({ where: { id: u.id }, data: { isActive: false } });
    await syncEmployment(u.id);
    await syncEmployment(u.id);
    rows = await prisma.workScheduleVersion.findMany({
      where: { userId: u.id },
      orderBy: { validFrom: 'asc' },
    });
    expect(rows.map((r) => r.active)).toEqual([true, false]);
    expect(rows[1]!.salaryUzs.toString()).toBe('4000000');
    expect(await isOnShift(u.id, at(todayLocal(), '12:00'))).toBe(false);
    expect((await getWorkDay(u.id, todayLocal())).employed).toBe(false);
    await prisma.user.update({ where: { id: u.id }, data: { isActive: true } });
    await syncEmployment(u.id);
    rows = await prisma.workScheduleVersion.findMany({ where: { userId: u.id } });
    expect(rows).toHaveLength(2); // shu kungi versiya almashtirildi
    expect(rows.find((r) => r.validFrom.toISOString().startsWith(todayLocal()))!.active).toBe(true);
    // Admin rolidagi xodimga versiya yozilmaydi.
    const a = await createUser({ role: 'ADMIN' });
    await syncEmployment(a.id);
    expect(await prisma.workScheduleVersion.count({ where: { userId: a.id } })).toBe(0);
  });

  it("user.created hodisasi → birinchi versiya (async tinglovchi, worker'siz to'g'ridan-to'g'ri)", async () => {
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/users')
      .set(bearer(admin.accessToken))
      .send({ login: 'yangi', name: 'Yangi', role: 'COURIER', password: 'password-123' });
    expect(r.status).toBe(201);
    // Hodisa navbatga tushadi; test worker'i yo'q — servisni chaqiramiz (idempotent).
    await syncEmployment(r.body.id as string);
    const v = await prisma.workScheduleVersion.findMany({ where: { userId: r.body.id as string } });
    expect(v).toHaveLength(1);
    expect(v[0]!.validFrom.toISOString().slice(0, 10)).toBe(todayLocal());
  });
});

describe('smena (5.5)', () => {
  it('isOnShift: ish vaqtida true; 19:00 da false; haftalik va DayOff kunida false; faolsizda false', async () => {
    // 2026-12-10 payshanba, 2026-12-13 yakshanba.
    const op = await staffUser('OPERATOR', { weeklyDaysOff: [7] });
    expect(await isOnShift(op.id, at('2026-12-10', '09:00'))).toBe(true);
    expect(await isOnShift(op.id, at('2026-12-10', '18:59'))).toBe(true);
    expect(await isOnShift(op.id, at('2026-12-10', '19:00'))).toBe(false);
    expect(await isOnShift(op.id, at('2026-12-10', '08:59'))).toBe(false);
    expect(await isOnShift(op.id, at('2026-12-13', '12:00'))).toBe(false);
    await prisma.dayOff.create({
      data: { userId: op.id, date: new Date('2026-12-11T00:00:00Z'), source: 'ADMIN' },
    });
    scheduleCache.invalidateLocal();
    expect(await isOnShift(op.id, at('2026-12-11', '12:00'))).toBe(false);
    const off = await staffUser('OPERATOR');
    await prisma.user.update({ where: { id: off.id }, data: { isActive: false } });
    scheduleCache.invalidateLocal();
    expect(await isOnShift(off.id, at('2026-12-10', '12:00'))).toBe(false);
    expect(await filterOnShift([op.id, off.id], at('2026-12-10', '12:00'))).toEqual([op.id]);
    // Versiyadan oldingi kun «ishda emas».
    const late = await staffUser('OPERATOR', { validFrom: '2026-12-15' });
    expect(await isOnShift(late.id, at('2026-12-14', '12:00'))).toBe(false);
    expect(await isOnShift(late.id, at('2026-12-15', '12:00'))).toBe(true);
  });

  it("issiq kesh: isOnShift bazaga bormaydi; boshqa nusxa 1 soniya ichida yangi jadvalni ko'radi", async () => {
    const op = await staffUser('OPERATOR', { start: '09:00', end: '19:00' });
    const day = todayLocal();
    const other = new ScheduleCache();
    await other.subscribe();
    try {
      await other.get();
      await scheduleCache.get();
      queryStats.count = 0;
      for (let i = 0; i < 50; i++) await isOnShift(op.id, at(day, '12:00'));
      await filterOnShift([op.id], at(day, '12:00'));
      expect(queryStats.count).toBe(0);
      const admin = actorFor(await createUser({ role: 'ADMIN' }));
      await putSchedule(
        op.id,
        { ...base, startTime: '13:00', endTime: '19:00', validFrom: day, version: 1 },
        admin,
      );
      const t0 = Date.now();
      await waitFor(
        async () => (await other.get()).versions.get(op.id)?.at(-1)?.startTime === '13:00',
        1000,
      );
      expect(Date.now() - t0).toBeLessThan(1000);
    } finally {
      await other.unsubscribe();
    }
  });

  it('ROUND_ROBIN (1.9.5): dam olish kuni belgilangan operatorga lid berilmaydi (haqiqiy provayder)', async () => {
    await seedCrm();
    resetStaff(); // registerShiftProvider(staffShiftProvider)
    await prisma.distributionConfig.upsert({
      where: { segment: 'RETAIL' },
      create: { segment: 'RETAIL', mode: 'ROUND_ROBIN' },
      update: { mode: 'ROUND_ROBIN' },
    });
    const a = await staffUser('OPERATOR', { start: '00:00', end: '23:59' });
    const b = await staffUser('OPERATOR', { start: '00:00', end: '23:59' });
    await setDayOff({ userId: b.id, date: todayLocal(), source: 'ADMIN' }, SYSTEM_ACTOR);
    expect(await shift.isOnShift(b.id)).toBe(false);
    const leads = [await lead(), await lead()];
    const res = await runRoundRobin('RETAIL');
    expect(Object.keys(res.assigned)).toEqual([a.id]);
    for (const l of leads) {
      const c = await prisma.client.findUniqueOrThrow({ where: { id: l.client.id } });
      expect(c.ownerId).toBe(a.id);
    }
    const up = await getUpcomingDaysOff([b.id], 4);
    expect(up[b.id]![0]).toBe(todayLocal());
  });
});

describe('dam olish kunlari (5.4)', () => {
  it('operator bugunni qilolmaydi, ertani qiladi; 15-kun → 400; ikki marta — bitta qator', async () => {
    const op = await staffUser('OPERATOR');
    const s = await loginAs(op.login);
    const post = (date: string) =>
      api().post('/api/v1/days-off').set(bearer(s.accessToken)).send({ date });
    let r = await post(todayLocal());
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('DAY_OFF_DATE_INVALID');
    r = await post(dayOffset(15));
    expect(r.body.error.code).toBe('DAY_OFF_DATE_INVALID');
    r = await post(dayOffset(14));
    expect(r.status).toBe(201);
    r = await post(dayOffset(1));
    expect(r.status).toBe(201);
    const again = await post(dayOffset(1));
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(r.body.id);
    expect(await prisma.dayOff.count({ where: { userId: op.id } })).toBe(2);
    // Parallel ikki so'rov — baribir bitta faol qator.
    const both = await Promise.all([post(dayOffset(3)), post(dayOffset(3))]);
    expect(both.map((x) => x.status).sort()).toEqual([200, 201]);
    expect(
      await prisma.dayOff.count({
        where: { userId: op.id, date: new Date(`${dayOffset(3)}T00:00:00Z`) },
      }),
    ).toBe(1);
    // Boshqa xodimga → 403; noto'g'ri sana → 400.
    const other = await staffUser('OPERATOR');
    r = await api()
      .post('/api/v1/days-off')
      .set(bearer(s.accessToken))
      .send({ userId: other.id, date: dayOffset(2) });
    expect(r.status).toBe(403);
    r = await post('2026-13-01');
    expect(r.status).toBe(400);
    // Bekor qilish: cancelledAt, qator qoladi; ikkinchi marta → 404.
    const del = await api().delete(`/api/v1/days-off/${again.body.id}`).set(bearer(s.accessToken));
    expect(del.status).toBe(204);
    const row = await prisma.dayOff.findUniqueOrThrow({ where: { id: again.body.id as string } });
    expect(row.cancelledAt).not.toBeNull();
    const del2 = await api().delete(`/api/v1/days-off/${again.body.id}`).set(bearer(s.accessToken));
    expect(del2.status).toBe(404);
    // GET ro'yxat: haftalik ham chiqadi.
    const list = await api()
      .get(`/api/v1/days-off?userId=${op.id}&from=${dayOffset(0)}&to=${dayOffset(20)}`)
      .set(bearer(s.accessToken));
    expect(list.status).toBe(200);
    expect(list.body.items.map((i: { date: string }) => i.date)).toContain(dayOffset(14));
  });

  it('usta bot orqali bugunni dam oladi; listDayOffOptions haftalikni chiqarmaydi; admin istalgan sana', async () => {
    const m = await staffUser('MASTER', { weeklyDaysOff: [] });
    const actor = { ...actorFor(m), permissions: new Set(['attendance.self'] as const) };
    const d = await setDayOff({ userId: m.id, date: todayLocal(), source: 'BOT' }, actor);
    expect(d).toMatchObject({ date: todayLocal(), source: 'BOT' });
    expect((await getWorkDay(m.id, todayLocal())).dayOffSource).toBe('BOT');
    const opts = await listDayOffOptions(m.id, actor);
    expect(opts[0]).toBe(todayLocal());
    expect(opts).toHaveLength(14);
    await cancelDayOff({ userId: m.id, date: todayLocal() }, actor);
    expect((await getWorkDay(m.id, todayLocal())).isDayOff).toBe(false);
    // Operatorning variantlari ertadan; haftalik dam olish kunlari chiqmaydi.
    const op = await staffUser('OPERATOR', { weeklyDaysOff: [1, 2, 3, 4, 5, 6, 7] });
    expect(await listDayOffOptions(op.id, actorFor(op))).toEqual([]);
    // Admin: o'tgan sana, audit bilan.
    const admin = await createAndLogin('ADMIN');
    const r = await api()
      .post('/api/v1/days-off')
      .set(bearer(admin.accessToken))
      .send({ userId: op.id, date: dayOffset(-30) });
    expect(r.status).toBe(201);
    expect(r.body.source).toBe('ADMIN');
    expect(await prisma.auditLog.count({ where: { action: 'dayoff.set' } })).toBe(1);
    // Kuzatilmaydigan xodim → 400.
    const r2 = await api()
      .post('/api/v1/days-off')
      .set(bearer(admin.accessToken))
      .send({ userId: admin.userId, date: dayOffset(1) });
    expect(r2.body.error.code).toBe('SCHEDULE_USER_INVALID');
    // Kurer/usta ruxsatsiz actor → 403.
    await expect(
      setDayOff({ userId: m.id, date: todayLocal(), source: 'BOT' }, {
        ...actorFor(m),
        permissions: new Set(),
      } as never),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it("days-off va schedules: tokensiz → 401, noto'g'ri so'rov → 400", async () => {
    expect((await api().get('/api/v1/days-off')).status).toBe(401);
    expect((await api().get('/api/v1/schedules')).status).toBe(401);
    const op = await createAndLogin('OPERATOR');
    const r = await api().get('/api/v1/days-off?from=bad').set(bearer(op.accessToken));
    expect(r.status).toBe(400);
  });
});

it('setSettings ishlaydi (staff.defaultSchedule yangi xodimga)', async () => {
  await setSettings({
    'staff.defaultSchedule': { start: '08:00', end: '17:00', lunchMinutes: 60 },
  });
  const u = await createUser({ role: 'MASTER' });
  await syncEmployment(u.id);
  const w = await getWorkDay(u.id, todayLocal());
  expect(w.dailyNormMinutes).toBe(480);
  await schedule(u.id, { validFrom: dayOffset(1), start: '10:00', end: '12:00' });
  expect((await getWorkDay(u.id, dayOffset(1))).dailyNormMinutes).toBe(60);
});

describe('tuzatishlar: rol o`zgarishi, oklad formati, DST (Tuzatuvchi-5)', () => {
  it("operator admin bo'lsa: o'tgan kunlar «ishda» qoladi, bugundan «ishda emas»", async () => {
    const u = await staffUser('OPERATOR', { validFrom: dayOffset(-40), weeklyDaysOff: [] });
    await prisma.user.update({ where: { id: u.id }, data: { role: 'ADMIN' } });
    await syncEmployment(u.id);
    scheduleCache.invalidateLocal();
    const rows = await prisma.workScheduleVersion.findMany({
      where: { userId: u.id },
      orderBy: { validFrom: 'asc' },
    });
    expect(rows.map((r) => [r.validFrom.toISOString().slice(0, 10), r.active])).toEqual([
      [dayOffset(-40), true],
      [todayLocal(), false],
    ]);
    expect((await getWorkDay(u.id, dayOffset(-35))).employed).toBe(true);
    expect((await getWorkDay(u.id, dayOffset(-1))).employed).toBe(true);
    expect((await getWorkDay(u.id, todayLocal())).employed).toBe(false);
    // Oylik hisobida o'tgan kun «kelmagan» (ABSENT), «ishda emas» emas.
    const { byUser } = await computeMonths([u.id], dayOffset(-35).slice(0, 7), await clock());
    const d = byUser.get(u.id)!.days.find((x) => x.result.date === dayOffset(-35))!;
    expect(d.result.flags).toContain('ABSENT');
    expect(d.result.flags).not.toContain('NOT_EMPLOYED');
  });

  it("admin operator bo'lsa: birinchi versiya bugundan (yaratilgan kundan emas); operator sifatida yaratilganda — yaratilgan kundan", async () => {
    const a = await createUser({ role: 'ADMIN' });
    await prisma.user.update({
      where: { id: a.id },
      data: { role: 'OPERATOR', createdAt: at(dayOffset(-30), '10:00') },
    });
    await syncEmployment(a.id); // user.updated (rol)
    let v = await prisma.workScheduleVersion.findMany({ where: { userId: a.id } });
    expect(v.map((r) => [r.validFrom.toISOString().slice(0, 10), r.active])).toEqual([
      [todayLocal(), true],
    ]);
    scheduleCache.invalidateLocal();
    expect((await getWorkDay(a.id, dayOffset(-1))).employed).toBe(false);
    expect((await getWorkDay(a.id, todayLocal())).employed).toBe(true);
    // Kecha «kelmagan» emas, «ishda emas».
    const { byUser } = await computeMonths([a.id], dayOffset(-1).slice(0, 7), await clock());
    const y = byUser.get(a.id)!.days.find((x) => x.result.date === dayOffset(-1))!;
    expect(y.result.flags).toContain('NOT_EMPLOYED');
    expect(y.result.absent).toBe(false);

    const o = await createUser({ role: 'OPERATOR' });
    await prisma.user.update({
      where: { id: o.id },
      data: { createdAt: at(dayOffset(-5), '10:00') },
    });
    await syncEmployment(o.id, { createdRole: 'OPERATOR' }); // user.created
    v = await prisma.workScheduleVersion.findMany({ where: { userId: o.id } });
    expect(v.map((r) => r.validFrom.toISOString().slice(0, 10))).toEqual([dayOffset(-5)]);
  });

  it('oklad Decimal bilan formatlanadi (A.4.5): kasr va katta summa aniq', async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await staffUser('OPERATOR');
    const r = await api()
      .put(`/api/v1/schedules/${op.id}`)
      .set(bearer(admin.accessToken))
      .send({ ...base, salaryUzs: '999999999999.99', version: 1 });
    expect(r.status).toBe(200);
    expect(r.body.current.salaryUzs).toBe('999999999999.99');
    const p = await putSchedule(op.id, { ...base, salaryUzs: '1000.1', version: 2 }, SYSTEM_ACTOR);
    expect(p.salaryUzs).toBe('1000.10');
    await prisma.workScheduleVersion.updateMany({
      where: { userId: op.id },
      data: { salaryUzs: '1234567.5' },
    });
    scheduleCache.invalidateLocal();
    const g2 = await api().get(`/api/v1/schedules/${op.id}`).set(bearer(admin.accessToken));
    expect(g2.body.current.salaryUzs).toBe('1234567.50');
  });

  it("getWorkDay DST kunida (Europe/Berlin) mahalliy 09:00–19:00; Asia/Tashkent o'zgarmaydi", async () => {
    const op = await staffUser('OPERATOR', { weeklyDaysOff: [] });
    const t = (await getWorkDay(op.id, '2026-03-29')).start;
    expect(t).toEqual(at('2026-03-29', '09:00')); // Toshkent: 04:00Z
    expect(t.toISOString()).toBe('2026-03-29T04:00:00.000Z');
    await setSettings({ 'company.timezone': 'Europe/Berlin' });
    for (const [date, start, end] of [
      ['2026-03-29', '2026-03-29T07:00:00.000Z', '2026-03-29T17:00:00.000Z'], // yozgi vaqtga
      ['2026-10-25', '2026-10-25T08:00:00.000Z', '2026-10-25T18:00:00.000Z'], // qishkiga
      ['2026-03-28', '2026-03-28T08:00:00.000Z', '2026-03-28T18:00:00.000Z'], // oddiy kun
    ] as const) {
      const w = await getWorkDay(op.id, date);
      expect([w.start.toISOString(), w.end.toISOString()]).toEqual([start, end]);
    }
    await setSettings({ 'company.timezone': 'Asia/Tashkent' });
  });
});
