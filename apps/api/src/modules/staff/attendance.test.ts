import { computeDay, type DayInput } from '@azauto/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import {
  activity,
  at,
  dayOffset,
  loginAs,
  mark,
  mm,
  papi,
  range,
  resetStaff,
  setSettings,
  staffUser,
  todayLocal,
} from '../../../test/staff.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { prisma, transaction } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { staff } from '../../lib/staff.js';
import { zonedTimeToUtc } from '../../lib/time.js';
import { flushActivity, recordActivity } from './activity.js';
import {
  attendanceDays,
  attendanceReminders,
  attendanceService,
  createAdminMark,
  getTodayAttendance,
} from './attendance.service.js';
import { setDayOff } from './schedule.service.js';

beforeEach(resetStaff);
afterEach(() => vi.restoreAllMocks());

const NET = (ip: string) => ({
  ip,
  label: null,
  addedAt: new Date().toISOString(),
  addedById: null,
});
const LOC = { id: 'L1', name: "Markaziy do'kon", lat: 41.3, lng: 69.2 };
/** `LOC` dan shimolga `m` metr. */
const north = (m: number) => ({
  lat: LOC.lat + (m / (2 * Math.PI * 6_371_000)) * 360,
  lng: LOC.lng,
});

describe('kunlik hisob (5.9, computeDay)', () => {
  const params = { maxGapMinutes: 40, lateGraceMinutes: 10, undertimeGraceMinutes: 10 };
  const day = (o: Partial<DayInput>): DayInput => ({
    date: '2026-12-09',
    today: '2026-12-14',
    calcStartDate: null,
    employed: true,
    isDayOff: false,
    startMs: mm('09:00') * 60_000,
    normMinutes: 540,
    activityMinutes: [],
    marks: [],
    params,
    ...o,
  });
  const ms = (t: string) => mm(t) * 60_000;

  it('5.9.5 misoli: kechikish 14, ishlagan 511, kam ishlangan 29', () => {
    const r = computeDay(
      day({
        activityMinutes: [
          mm('09:14'),
          mm('09:20'),
          mm('09:50'),
          ...range('10:20', '12:30'),
          ...range('13:30', '18:40'),
        ],
        marks: [
          { ms: ms('09:14'), kind: 'IN' },
          { ms: ms('18:45'), kind: 'OUT' },
        ],
      }),
    );
    expect(r).toMatchObject({
      lateMinutes: 14,
      workedMinutes: 511,
      undertimeMinutes: 29,
      left: true,
    });
    expect(r.flags).toEqual(['LATE', 'UNDERTIME']);
  });

  it('kechikish 10 → 0, 11 → 11; kam ishlash farqi 10 → 0, 11 → 11', () => {
    expect(computeDay(day({ activityMinutes: range('09:10', '18:20') })).lateMinutes).toBe(0);
    expect(computeDay(day({ activityMinutes: range('09:11', '18:20') })).lateMinutes).toBe(11);
    const a = computeDay(day({ activityMinutes: range('09:00', '17:50') }));
    expect([a.workedMinutes, a.undertimeMinutes, a.flags]).toEqual([530, 0, ['FULL']]);
    const b = computeDay(day({ activityMinutes: range('09:00', '17:49') }));
    expect([b.workedMinutes, b.undertimeMinutes]).toEqual([529, 11]);
  });

  it("OUT dan keyin 20 daqiqada IN — oraliq qo'shilmaydi; NOT_COUNTED; DAY_OFF; kelmagan", () => {
    const r = computeDay(
      day({
        marks: [
          { ms: ms('09:00'), kind: 'IN' },
          { ms: ms('12:00'), kind: 'OUT' },
          { ms: ms('12:20'), kind: 'IN' },
          { ms: ms('18:00'), kind: 'OUT' },
        ],
        activityMinutes: [...range('09:00', '12:00'), ...range('12:20', '18:00')],
      }),
    );
    expect(r.workedMinutes).toBe(520);
    expect(computeDay(day({ calcStartDate: '2026-12-10' })).flags).toEqual(['NOT_COUNTED']);
    const off = computeDay(day({ isDayOff: true, activityMinutes: range('10:00', '11:00') }));
    expect([off.flags, off.undertimeMinutes, off.workedMinutes]).toEqual([['DAY_OFF'], 0, 60]);
    const abs = computeDay(day({}));
    expect([abs.absent, abs.undertimeMinutes, abs.flags]).toEqual([
      true,
      540,
      ['ABSENT', 'UNDERTIME'],
    ]);
    const ne = computeDay(day({ employed: false }));
    expect([ne.absent, ne.undertimeMinutes, ne.notEmployedMinutes, ne.flags]).toEqual([
      false,
      0,
      540,
      ['NOT_EMPLOYED'],
    ]);
    // Bugun: ochiq va oxirgi nuqtadan 40 daq o'tmagan → AT_WORK; hozirgacha qo'shiladi.
    const t = computeDay(
      day({ date: '2026-12-14', nowMs: ms('10:30'), activityMinutes: [mm('10:00')] }),
    );
    expect([t.flags, t.workedMinutes]).toEqual([['AT_WORK', 'LATE'], 30]);
    expect(computeDay(day({ date: '2026-12-20' })).flags).toEqual(['FUTURE']);
  });
});

describe("qo'lda Keldim/Ketdim (5.8.4)", () => {
  it("do'kon IP'sidan → MANUAL_NETWORK; ikkinchisi → 409 ALREADY_IN; Ketdim → Qaytib keldim; ochiq INsiz Ketdim → 409", async () => {
    await setSettings({ 'attendance.officeNetworks': [NET('10.20.30.1')] });
    const op = await staffUser('OPERATOR');
    const s = await loginAs(op.login, 'WEB', '10.20.30.44');
    const post = (path: string, body: object = {}) =>
      papi()
        .post(`/api/v1/attendance/${path}`)
        .set(bearer(s.accessToken))
        .set('X-Forwarded-For', '10.20.30.44')
        .send(body);
    let r = await post('check-out');
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('ATTENDANCE_NOT_IN');
    r = await post('check-in');
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      kind: 'IN',
      method: 'MANUAL_NETWORK',
      ip: '10.20.30.44',
      deviceType: 'WEB',
    });
    r = await post('check-in');
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('ATTENDANCE_ALREADY_IN');
    expect(r.body.error.details.since).toBeTruthy();
    r = await post('check-out');
    expect(r.status).toBe(201);
    const me = await papi().get('/api/v1/attendance/me').set(bearer(s.accessToken));
    expect(me.body).toMatchObject({
      tracked: true,
      zoneConfigured: true,
      open: false,
      leftToday: true,
    });
    r = await post('check-in');
    expect(r.status).toBe(201);
    const me2 = await papi().get('/api/v1/attendance/me').set(bearer(s.accessToken));
    expect(me2.body).toMatchObject({ open: true, leftToday: false });
    expect(await prisma.attendanceMark.count({ where: { userId: op.id } })).toBe(3);
    // lat'siz lng → 400.
    r = await post('check-in', { lng: 69 });
    expect(r.status).toBe(400);
  });

  it("boshqa IP, GPS yo'q → NOT_IN_ZONE; GPS 260 m (radius 200, aniqlik 80) qabul; 400 m → TOO_FAR; aniqlik 500 ham 150 dan oshmaydi", async () => {
    await setSettings({
      'attendance.officeNetworks': [NET('10.20.30.1')],
      'attendance.officeLocations': [LOC],
    });
    const op = await staffUser('OPERATOR');
    const s = await loginAs(op.login, 'MOBILE');
    const post = (path: string, body: object = {}) =>
      papi()
        .post(`/api/v1/attendance/${path}`)
        .set(bearer(s.accessToken))
        .set('X-Forwarded-For', '99.1.1.1')
        .send(body);
    let r = await post('check-in');
    expect(r.body.error.code).toBe('ATTENDANCE_NOT_IN_ZONE');
    r = await post('check-in', { ...north(400), accuracyM: 80 });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({ code: 'ATTENDANCE_TOO_FAR', details: { distanceM: 400 } });
    r = await post('check-in', { ...north(360), accuracyM: 500 });
    expect(r.body.error).toMatchObject({ code: 'ATTENDANCE_TOO_FAR', details: { distanceM: 360 } });
    r = await post('check-in', { ...north(260), accuracyM: 80 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      method: 'MANUAL_GPS',
      distanceM: 260,
      locationId: 'L1',
      locationName: "Markaziy do'kon",
      accuracyM: 80,
    });
    r = await post('check-out', { ...north(340), accuracyM: 500 });
    expect(r.status).toBe(201);
  });

  it("zona sozlanmagan → 409 ZONE_NOT_CONFIGURED; admin /check-in → 403; parallel ikki check-in — bittasi o'tadi", async () => {
    const op = await staffUser('OPERATOR');
    const s = await loginAs(op.login);
    let r = await api().post('/api/v1/attendance/check-in').set(bearer(s.accessToken)).send({});
    expect(r.body.error.code).toBe('ATTENDANCE_ZONE_NOT_CONFIGURED');
    const admin = await createAndLogin('ADMIN');
    r = await api().post('/api/v1/attendance/check-in').set(bearer(admin.accessToken)).send({});
    expect(r.status).toBe(403);
    expect((await api().get('/api/v1/attendance/me').set(bearer(admin.accessToken))).status).toBe(
      403,
    );
    expect(
      (await api().post('/api/v1/attendance/ping').set(bearer(admin.accessToken)).send({})).status,
    ).toBe(403);
    await setSettings({ 'attendance.officeNetworks': [NET('127.0.0.5'), NET('::1')] });
    const both = await Promise.all([
      api().post('/api/v1/attendance/check-in').set(bearer(s.accessToken)).send({}),
      api().post('/api/v1/attendance/check-in').set(bearer(s.accessToken)).send({}),
    ]);
    expect(both.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(await prisma.attendanceMark.count()).toBe(1);
    // ping: noto'g'ri tana → 400.
    expect(
      (await api().post('/api/v1/attendance/ping').set(bearer(s.accessToken)).send({ lat: 'x' }))
        .status,
    ).toBe(400);
  });

  it("bot: faqat GPS (BOT_GPS); kuryer faolligi yozilgandan keyin ham Ketdim ishlaydi (Ombor muammosi yo'q)", async () => {
    await setSettings({ 'attendance.officeLocations': [LOC] });
    const c = await staffUser('COURIER');
    const bot = { ...actorFor(c), permissions: new Set(['attendance.self'] as const) } as never;
    const inn = await attendanceService.checkIn(
      { userId: c.id, via: 'BOT', location: north(50) },
      bot,
    );
    expect(inn).toMatchObject({ method: 'BOT_GPS', accuracyM: null, distanceM: 50 });
    await recordActivity({
      userId: c.id,
      at: new Date(),
      kind: 'EXTERNAL',
      source: 'courier',
      inZone: false,
    });
    await flushActivity();
    const out = await attendanceService.checkOut(
      { userId: c.id, via: 'BOT', location: north(10) },
      bot,
    );
    expect(out.kind).toBe('OUT');
    await expect(
      attendanceService.checkOut({ userId: c.id, via: 'BOT', location: north(10) }, bot),
    ).rejects.toMatchObject({ code: 'ATTENDANCE_NOT_IN' });
    // Bot GPS'da aniqlik hisobga olinmaydi: 260 m → uzoq.
    await expect(
      attendanceService.checkIn(
        { userId: c.id, via: 'BOT', location: { ...north(260), accuracy: 100 } },
        bot,
      ),
    ).rejects.toMatchObject({ code: 'ATTENDANCE_TOO_FAR' });
    // Ruxsatsiz actor → 403.
    await expect(
      attendanceService.checkIn({ userId: c.id, via: 'BOT', location: north(5) }, {
        ...actorFor(c),
        permissions: new Set(),
      } as never),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // Boshqa xodim nomidan → 403.
    const other = await staffUser('COURIER');
    await expect(
      attendanceService.checkIn({ userId: other.id, via: 'BOT', location: north(5) }, bot),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // Socket va hodisa: attendance.marked belgilari.
    expect(await prisma.attendanceMark.count({ where: { userId: c.id } })).toBe(2);
  });
});

describe("admin tuzatishi va ko'rinishlar (5.8.6, 5.10)", () => {
  it("admin belgisi: kelajak → 400; kuzatilmaydigan → 400; operator → 403; o'chirish 204/404; audit", async () => {
    const admin = await createAndLogin('ADMIN');
    const op = await staffUser('OPERATOR');
    const post = (body: object, token = admin.accessToken) =>
      api().post('/api/v1/attendance/marks').set(bearer(token)).send(body);
    let r = await post({
      userId: op.id,
      at: new Date(Date.now() + 10 * 60_000).toISOString(),
      kind: 'IN',
    });
    expect(r.body.error.code).toBe('ATTENDANCE_MARK_INVALID');
    r = await post({ userId: admin.userId, at: new Date().toISOString(), kind: 'IN' });
    expect(r.body.error.code).toBe('ATTENDANCE_NOT_TRACKED');
    r = await post({ userId: op.id, at: 'kecha', kind: 'IN' });
    expect(r.status).toBe(400);
    r = await post({
      userId: op.id,
      at: at(dayOffset(-1), '09:00').toISOString(),
      kind: 'IN',
      comment: 'kasal edi',
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      method: 'ADMIN',
      createdById: admin.userId,
      date: dayOffset(-1),
    });
    const s = await loginAs(op.login);
    expect(
      (await post({ userId: op.id, at: new Date().toISOString(), kind: 'IN' }, s.accessToken))
        .status,
    ).toBe(403);
    expect(
      (await api().delete(`/api/v1/attendance/marks/${r.body.id}`).set(bearer(s.accessToken)))
        .status,
    ).toBe(403);
    let d = await api()
      .delete(`/api/v1/attendance/marks/${r.body.id}`)
      .set(bearer(admin.accessToken));
    expect(d.status).toBe(204);
    d = await api().delete(`/api/v1/attendance/marks/${r.body.id}`).set(bearer(admin.accessToken));
    expect(d.status).toBe(404);
    expect(
      (await api().delete('/api/v1/attendance/marks/xyz').set(bearer(admin.accessToken))).status,
    ).toBe(400);
    const audits = await prisma.auditLog.findMany({ where: { entityType: 'AttendanceMark' } });
    expect(audits.map((a) => a.action).sort()).toEqual([
      'attendance.mark_create',
      'attendance.mark_delete',
    ]);
    // Belgilar ro'yxati: o'chirilgani ham, kim o'chirgani bilan.
    const list = await api()
      .get(`/api/v1/attendance/marks?userId=${op.id}&date=${dayOffset(-1)}`)
      .set(bearer(admin.accessToken));
    expect(list.body.items[0]).toMatchObject({ deletedById: admin.userId, comment: 'kasal edi' });
  });

  it("operator boshqa xodimning davomatini ko'rmaydi (403); o'ziniki 200; oy oralig'idan tashqari → 400", async () => {
    const op = await staffUser('OPERATOR');
    const other = await staffUser('OPERATOR');
    const s = await loginAs(op.login);
    const month = todayLocal().slice(0, 7);
    let r = await api()
      .get(`/api/v1/attendance/days?userId=${other.id}&month=${month}`)
      .set(bearer(s.accessToken));
    expect(r.status).toBe(403);
    r = await api()
      .get(`/api/v1/attendance/marks?userId=${other.id}&date=${todayLocal()}`)
      .set(bearer(s.accessToken));
    expect(r.status).toBe(403);
    r = await api().get(`/api/v1/attendance/days?month=${month}`).set(bearer(s.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.days[0].date >= r.body.days.at(-1).date).toBe(true);
    expect(r.body.params).toEqual({
      maxGapMinutes: 40,
      lateGraceMinutes: 10,
      undertimeGraceMinutes: 10,
    });
    r = await api().get('/api/v1/attendance/days?month=2020-01').set(bearer(s.accessToken));
    expect(r.body.error.code).toBe('PAYROLL_MONTH_INVALID');
    r = await api().get('/api/v1/attendance/days?month=2026-13').set(bearer(s.accessToken));
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
    expect(
      (await api().get(`/api/v1/attendance/summary?month=${month}`).set(bearer(s.accessToken)))
        .status,
    ).toBe(403);
    expect((await api().get('/api/v1/attendance/zone').set(bearer(s.accessToken))).status).toBe(
      403,
    );
    expect(
      (await api().post('/api/v1/attendance/zone/locations').set(bearer(s.accessToken)).send({}))
        .status,
    ).toBe(403);
    const today = await api().get('/api/v1/attendance/today').set(bearer(s.accessToken));
    expect(today.body.items.map((i: { userId: string }) => i.userId)).toEqual([op.id]);
  });

  it("admin o'tgan sanani dam olish qilsa, o'sha kun kelmagan va kam ishlangandan chiqadi; 12-15 da kirgan → NOT_EMPLOYED", async () => {
    const op = await staffUser('OPERATOR', { validFrom: dayOffset(-40), weeklyDaysOff: [] });
    const y = dayOffset(-1);
    const month = y.slice(0, 7);
    const get = async () =>
      (await attendanceDays(actorFor(op), { month })).days.find((d) => d.date === y)!;
    expect((await get()).flags).toEqual(['ABSENT', 'UNDERTIME']);
    await setDayOff({ userId: op.id, date: y, source: 'ADMIN' }, SYSTEM_ACTOR);
    const d = await get();
    expect([d.flags, d.undertimeMinutes, d.dayOffSource]).toEqual([['DAY_OFF'], 0, 'ADMIN']);
    const late = await staffUser('OPERATOR', { validFrom: todayLocal(), weeklyDaysOff: [] });
    const v = await attendanceDays(actorFor(late), { month });
    const yd = v.days.find((x) => x.date === y)!;
    expect(yd.flags).toEqual(['NOT_EMPLOYED']);
    expect(v.totals.absentDays).toBe(0);
  });

  it("bugun katakchasi: DAY_OFF, LEFT, AT_WORK (kechikish bilan), NOT_ARRIVED; staff porti va summary; yashirin xodim yo'q", async () => {
    const t = todayLocal();
    const a = await staffUser('OPERATOR', { weeklyDaysOff: [], start: '00:00', end: '23:59' });
    const b = await staffUser('OPERATOR', { weeklyDaysOff: [], start: '00:00', end: '23:59' });
    const c = await staffUser('OPERATOR', { weeklyDaysOff: [], start: '00:00', end: '23:59' });
    const d = await staffUser('OPERATOR', { weeklyDaysOff: [] });
    const hidden = await staffUser('OPERATOR', { weeklyDaysOff: [] });
    await setDayOff({ userId: a.id, date: t, source: 'ADMIN' }, SYSTEM_ACTOR);
    await mark(b.id, t, '00:30', 'IN');
    await mark(b.id, t, '00:40', 'OUT');
    await activity(c.id, t, [mm('00:20')]);
    await setSettings({ 'staff.hiddenUserIds': [hidden.id] });
    const m = await staff.getTodayAttendance([a.id, b.id, c.id, d.id]);
    expect(m.get(a.id)!.state).toBe('DAY_OFF');
    expect(m.get(b.id)).toMatchObject({
      state: 'LEFT',
      firstAt: at(t, '00:30'),
      leftAt: at(t, '00:40'),
      lateMinutes: 30,
    });
    expect(m.get(c.id)).toMatchObject({
      state: 'AT_WORK',
      firstAt: at(t, '00:20'),
      lateMinutes: 20,
    });
    expect(m.get(d.id)).toEqual({ state: 'NOT_ARRIVED' });
    expect(await getTodayAttendance([], t)).toEqual(new Map());
    const admin = await createAndLogin('ADMIN');
    const today = await api().get('/api/v1/attendance/today').set(bearer(admin.accessToken));
    expect(today.body.items.map((i: { userId: string }) => i.userId).sort()).toEqual(
      [a.id, b.id, c.id, d.id].sort(),
    );
    const sum = await api()
      .get(`/api/v1/attendance/summary?month=${t.slice(0, 7)}`)
      .set(bearer(admin.accessToken));
    expect(sum.status).toBe(200);
    expect(sum.body.items.find((i: { userId: string }) => i.userId === hidden.id)).toBeUndefined();
    expect(sum.body.items.find((i: { userId: string }) => i.userId === b.id).today.state).toBe(
      'LEFT',
    );
  });

  it("zona API: hozirgi internetni qo'shish (bir tarmoqda takrorlanmaydi), o'chirish; joy qo'shish/o'chirish (404)", async () => {
    const admin = await createAndLogin('ADMIN');
    const add = () =>
      papi()
        .post('/api/v1/attendance/zone/networks/current')
        .set(bearer(admin.accessToken))
        .set('X-Forwarded-For', '81.1.1.5')
        .send({ label: 'Wi-Fi' });
    let r = await add();
    expect(r.status).toBe(200);
    expect(r.body.networks.map((n: { ip: string }) => n.ip)).toEqual(['81.1.1.5']);
    r = await papi()
      .post('/api/v1/attendance/zone/networks/current')
      .set(bearer(admin.accessToken))
      .set('X-Forwarded-For', '81.1.1.77')
      .send({});
    expect(r.body.networks).toHaveLength(1);
    expect(r.body.currentIsOffice).toBe(true);
    r = await papi()
      .get('/api/v1/attendance/zone')
      .set(bearer(admin.accessToken))
      .set('X-Forwarded-For', '81.1.2.1');
    expect(r.body).toMatchObject({
      currentIp: '81.1.2.1',
      currentIsOffice: false,
      radiusMeters: 200,
      learnedToday: [],
    });
    expect(
      (
        await api()
          .delete('/api/v1/attendance/zone/networks/81.1.1.5')
          .set(bearer(admin.accessToken))
      ).status,
    ).toBe(204);
    const loc = await api()
      .post('/api/v1/attendance/zone/locations')
      .set(bearer(admin.accessToken))
      .send({ name: "Do'kon", lat: 41.3, lng: 69.2 });
    expect(loc.status).toBe(201);
    expect(
      (
        await api()
          .post('/api/v1/attendance/zone/locations')
          .set(bearer(admin.accessToken))
          .send({ name: '', lat: 1, lng: 1 })
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .delete(`/api/v1/attendance/zone/locations/${loc.body.id}`)
          .set(bearer(admin.accessToken))
      ).status,
    ).toBe(204);
    const d = await api()
      .delete(`/api/v1/attendance/zone/locations/${loc.body.id}`)
      .set(bearer(admin.accessToken));
    expect(d.body.error.code).toBe('ZONE_LOCATION_NOT_FOUND');
    expect(await prisma.auditLog.count({ where: { action: 'setting.update' } })).toBeGreaterThan(0);
  });
});

describe('davomat eslatmalari sharti (5.11)', () => {
  it('staffNotStarted, fieldNotCheckedIn (SELF/ADMINS), teamDigest', async () => {
    const t = todayLocal();
    const op = await staffUser('OPERATOR', { weeklyDaysOff: [], name: 'Ali' });
    const active = await staffUser('OPERATOR', { weeklyDaysOff: [], name: 'Vali' });
    const m = await staffUser('MASTER', { weeklyDaysOff: [], name: 'Usta' });
    const c = await staffUser('COURIER', { weeklyDaysOff: [], name: 'Kuryer' });
    await activity(active.id, t, [mm('08:50')]);
    await mark(c.id, t, '08:55', 'IN', 'BOT_GPS');
    expect(await attendanceReminders.staffNotStarted(at(t, '09:04'))).toEqual([]);
    expect(await attendanceReminders.staffNotStarted(at(t, '09:05'))).toEqual([
      { userId: op.id, scheduleStart: at(t, '09:00') },
    ]);
    expect(await attendanceReminders.staffNotStarted(at(t, '11:00'))).toEqual([]);
    expect(await attendanceReminders.fieldNotCheckedIn(at(t, '09:14'))).toEqual([]);
    expect(await attendanceReminders.fieldNotCheckedIn(at(t, '09:15'))).toEqual([
      { userId: m.id, level: 'SELF', scheduleStart: at(t, '09:00') },
    ]);
    expect(
      (await attendanceReminders.fieldNotCheckedIn(at(t, '10:00'))).map((x) => x.level),
    ).toEqual(['SELF', 'ADMINS']);
    expect(
      (await attendanceReminders.fieldNotCheckedIn(at(t, '13:00'))).map((x) => x.level),
    ).toEqual(['SELF']);
    await setDayOff({ userId: m.id, date: t, source: 'ADMIN' }, SYSTEM_ACTOR);
    expect(await attendanceReminders.fieldNotCheckedIn(at(t, '10:00'))).toEqual([]);
    const dg = await attendanceReminders.teamDigest(t);
    expect(dg.arrived.map((x) => x.name).sort()).toEqual(['Kuryer', 'Vali']);
    expect(dg.notArrived.map((x) => [x.name, x.scheduleStart])).toEqual([['Ali', '09:00']]);
    expect(dg.dayOff.map((x) => x.name)).toEqual(['Usta']);
    // Admin kuzatilmaydi.
    await createUser({ role: 'ADMIN' });
    expect((await attendanceReminders.teamDigest(t)).notArrived).toHaveLength(1);
  });
});

describe('tuzatishlar: ping, tranzaksiya, eslatmalar, DST (Tuzatuvchi-5)', () => {
  const BERLIN = 'Europe/Berlin';
  const berlin = (date: string, time: string) => zonedTimeToUtc(date, time, BERLIN);

  it("ping: Redis o'chiq bo'lsa ham 204 (5.8.3); IP o'rganish (bazada) ishlayveradi", async () => {
    await setSettings({ 'attendance.officeLocations': [LOC] });
    const op = await staffUser('OPERATOR');
    const s = await loginAs(op.login, 'WEB', '44.44.44.1');
    const realSet = redis.set.bind(redis);
    const spy = vi
      .spyOn(redis, 'set')
      .mockImplementation(((key: string, ...rest: unknown[]) =>
        key.startsWith('att:ping:')
          ? Promise.reject(new Error('redis yo`q'))
          : (realSet as (...a: unknown[]) => unknown)(key, ...rest)) as never);
    const r = await papi()
      .post('/api/v1/attendance/ping')
      .set(bearer(s.accessToken))
      .set('X-Forwarded-For', '44.44.44.1')
      .send({ ...north(20), accuracyM: 10 });
    expect(r.status).toBe(204);
    expect(spy.mock.calls.some(([key]) => String(key).startsWith('att:ping:'))).toBe(true);
    const l = await prisma.learnedOfficeNetwork.findMany();
    expect(l.map((x) => [x.ip, x.reason])).toEqual([['44.44.44.1', 'GPS_CONFIRMED']]);
  });

  it('checkIn/checkOut va createAdminMark opts.tx bilan shu tranzaksiyada ishlaydi (S.1.4)', async () => {
    await setSettings({ 'attendance.officeLocations': [LOC] });
    const c = await staffUser('COURIER');
    const bot = { ...actorFor(c), permissions: new Set(['attendance.self'] as const) } as never;
    // Tashqi tranzaksiya bekor bo'lsa belgi ham yo'q.
    await expect(
      transaction(async (tx) => {
        await attendanceService.checkIn({ userId: c.id, via: 'BOT', location: north(5) }, bot, {
          tx,
        });
        expect(await tx.attendanceMark.count({ where: { userId: c.id } })).toBe(1);
        throw new Error('bekor');
      }),
    ).rejects.toThrow('bekor');
    expect(await prisma.attendanceMark.count({ where: { userId: c.id } })).toBe(0);
    // Commit bo'lsa — IN va OUT bitta tranzaksiyada.
    await transaction(async (tx) => {
      await attendanceService.checkIn({ userId: c.id, via: 'BOT', location: north(5) }, bot, {
        tx,
      });
      await attendanceService.checkOut({ userId: c.id, via: 'BOT', location: north(5) }, bot, {
        tx,
      });
    });
    expect(
      (
        await prisma.attendanceMark.findMany({ where: { userId: c.id }, orderBy: { at: 'asc' } })
      ).map((m) => m.kind),
    ).toEqual(['IN', 'OUT']);
    const op = await staffUser('OPERATOR');
    await expect(
      transaction(async (tx) => {
        await createAdminMark(
          SYSTEM_ACTOR,
          { userId: op.id, at: at(dayOffset(-1), '09:00').toISOString(), kind: 'IN' },
          { tx },
        );
        throw new Error('bekor');
      }),
    ).rejects.toThrow('bekor');
    expect(await prisma.attendanceMark.count({ where: { userId: op.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: 'attendance.mark_create' } })).toBe(0);
  });

  it('eslatmalar staff.hiddenUserIds dagi xizmat akkauntlariga yuborilmaydi (5.2.4, 5.11)', async () => {
    const t = todayLocal();
    const op = await staffUser('OPERATOR', { weeklyDaysOff: [] });
    const svc = await staffUser('OPERATOR', { weeklyDaysOff: [] });
    const m = await staffUser('MASTER', { weeklyDaysOff: [] });
    const svcM = await staffUser('MASTER', { weeklyDaysOff: [] });
    await setSettings({ 'staff.hiddenUserIds': [svc.id, svcM.id] });
    expect(
      (await attendanceReminders.staffNotStarted(at(t, '09:10'))).map((x) => x.userId),
    ).toEqual([op.id]);
    expect(
      (await attendanceReminders.fieldNotCheckedIn(at(t, '10:00'))).map((x) => [x.userId, x.level]),
    ).toEqual([
      [m.id, 'SELF'],
      [m.id, 'ADMINS'],
    ]);
  });

  it("DST (Europe/Berlin, 2026-03-29): eslatma va kunlik hisob smenani mahalliy vaqt bo'yicha oladi", async () => {
    const d = '2026-03-29'; // 02:00 → 03:00, kun 23 soat
    const op = await staffUser('OPERATOR', { weeklyDaysOff: [], start: '09:00', end: '18:00' });
    const late = await staffUser('OPERATOR', { weeklyDaysOff: [], start: '09:00', end: '18:00' });
    await setSettings({ 'company.timezone': BERLIN });
    // Eslatma: 09:05 (mahalliy) da «ish boshlamadi», jadval boshi 09:00 CEST = 07:00Z.
    const rem = await attendanceReminders.staffNotStarted(berlin(d, '09:05'));
    expect(rem.map((x) => [x.userId, x.scheduleStart.toISOString()]).sort()).toEqual(
      [op.id, late.id].sort().map((id) => [id, '2026-03-29T07:00:00.000Z']),
    );
    expect(await attendanceReminders.staffNotStarted(berlin(d, '09:04'))).toEqual([]);
    // Kunlik hisob: 09:30 da keldi, 12:00 da ketdi → 30 daq kech, 150 daq ishlagan.
    for (const [kind, time] of [
      ['IN', '09:30'],
      ['OUT', '12:00'],
    ] as const) {
      await prisma.attendanceMark.create({
        data: {
          userId: late.id,
          date: new Date(`${d}T00:00:00Z`),
          at: berlin(d, time),
          kind,
          method: 'ADMIN',
        },
      });
    }
    await activity(late.id, d, range('09:30', '12:00'));
    const days = await attendanceDays(actorFor(late), { month: '2026-03' });
    const day = days.days.find((x) => x.date === d)!;
    expect(day).toMatchObject({ lateMinutes: 30, workedMinutes: 150 });
    expect(day.firstAt).toEqual(berlin(d, '09:30'));
    expect(day.lastAt).toEqual(berlin(d, '12:00'));
    await setSettings({ 'company.timezone': 'Asia/Tashkent' });
    // Toshkent natijasi avvalgidek: jadval boshi = mahalliy 09:00.
    const t = todayLocal();
    expect(
      (await attendanceReminders.staffNotStarted(at(t, '09:05'))).map((x) => x.scheduleStart),
    ).toEqual([at(t, '09:00'), at(t, '09:00')]);
  });
});
