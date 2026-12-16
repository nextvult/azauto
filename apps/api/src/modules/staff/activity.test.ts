import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { createAndLogin, createUser, waitFor } from '../../../test/helpers.js';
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
import { bearer } from '../../../test/helpers.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { listCleanupJobs } from '../../lib/registries.js';
import { cleanupActivity } from '../../jobs/staff.js';
import { activityKey, DIRTY_SET, flushActivity, writeActivity } from './activity.js';
import { attendanceDays, autoCloseAttendance, ping } from './attendance.service.js';

beforeEach(resetStaff);
afterEach(() => vi.restoreAllMocks());

const NET = (ip: string) => ({
  ip,
  label: null,
  addedAt: new Date().toISOString(),
  addedById: null,
});
const office = () => setSettings({ 'attendance.officeNetworks': [NET('1.2.3.10')] });
const marksOf = (userId: string, date = todayLocal()) =>
  prisma.attendanceMark.findMany({
    where: { userId, date: new Date(`${date}T00:00:00Z`) },
    orderBy: { at: 'asc' },
  });
const req = (userId: string, time: string, ip: string, deviceType: 'WEB' | 'MOBILE' = 'WEB') =>
  writeActivity({ userId, at: at(todayLocal(), time), kind: 'REQUEST', sourceKey: ip, deviceType });

describe("so'rov faolligi (5.7.2, 5.7.3)", () => {
  it("X-User-Action'siz GET yozmaydi; POST yozadi; X-User-Action: 0 bilan POST yozmaydi; GET + 1 yozadi", async () => {
    const op = await staffUser('OPERATOR');
    const s = await loginAs(op.login, 'WEB', '7.7.7.7');
    const keys = async () => (await redis.keys(`act:*:${op.id}:*`)).sort();
    await papi()
      .get('/api/v1/attendance/me')
      .set(bearer(s.accessToken))
      .set('X-Forwarded-For', '7.7.7.7');
    await papi()
      .post('/api/v1/days-off')
      .set(bearer(s.accessToken))
      .set('X-Forwarded-For', '7.7.7.8')
      .set('X-User-Action', '0')
      .send({ date: dayOffset(1) });
    await new Promise((r) => setTimeout(r, 100));
    expect(await keys()).toEqual([]);
    await papi()
      .post('/api/v1/days-off')
      .set(bearer(s.accessToken))
      .set('X-Forwarded-For', '7.7.7.7')
      .send({ date: dayOffset(2) });
    const k = activityKey(todayLocal(), op.id, 'REQUEST', '7.7.7.7');
    await waitFor(async () => (await keys()).includes(k));
    await papi()
      .get('/api/v1/attendance/me')
      .set(bearer(s.accessToken))
      .set('X-Forwarded-For', '7.7.7.9')
      .set('X-User-Action', '1');
    await waitFor(async () => (await keys()).length === 2);
    expect(await redis.hget(`actmeta:${k}`, 'deviceType')).toBe('WEB');
    expect(await redis.sismember(DIRTY_SET, k)).toBe(1);
    // Istisno yo'l: ping REQUEST yozmaydi.
    await papi()
      .post('/api/v1/attendance/ping')
      .set(bearer(s.accessToken))
      .set('X-Forwarded-For', '7.7.7.10')
      .set('X-User-Action', '1')
      .send({ lat: 41, lng: 69 });
    await new Promise((r) => setTimeout(r, 100));
    expect((await keys()).some((x) => x.endsWith('7.7.7.10'))).toBe(false);
  });

  it("admin so'rovlari faollik yozmaydi", async () => {
    const admin = await createAndLogin('ADMIN');
    await papi()
      .post('/api/v1/attendance/zone/locations')
      .set(bearer(admin.accessToken))
      .send({ name: "Do'kon", lat: 41.3, lng: 69.2 });
    await papi()
      .get('/api/v1/attendance/zone')
      .set(bearer(admin.accessToken))
      .set('X-User-Action', '1');
    await new Promise((r) => setTimeout(r, 150));
    expect(await redis.keys('act:*')).toEqual([]);
  });

  it("bir daqiqada 100 so'rov → Redis'ga 1 ta yozuv", async () => {
    const op = await staffUser('OPERATOR');
    const spy = vi.spyOn(redis, 'pipeline');
    const t = at(todayLocal(), '10:15');
    for (let i = 0; i < 100; i++) {
      await writeActivity({
        userId: op.id,
        at: new Date(t.getTime() + i * 100),
        kind: 'REQUEST',
        sourceKey: '1.1.1.1',
      });
    }
    expect(spy).toHaveBeenCalledTimes(1);
    expect(
      await redis.getbit(activityKey(todayLocal(), op.id, 'REQUEST', '1.1.1.1'), mm('10:15')),
    ).toBe(1);
  });

  it("Redis o'chiq bo'lsa so'rovlar ishlayveradi", async () => {
    const op = await staffUser('OPERATOR');
    const s = await loginAs(op.login);
    vi.spyOn(redis, 'pipeline').mockImplementation(() => {
      throw new Error('redis yo`q');
    });
    const r = await papi()
      .post('/api/v1/days-off')
      .set(bearer(s.accessToken))
      .send({ date: dayOffset(1) });
    expect(r.status).toBe(201);
    await new Promise((r2) => setTimeout(r2, 50));
  });
});

describe('flush, zona tasnifi, avtomatik keldi (5.7.4, 5.8.1)', () => {
  it("do'kon IP 1.2.3.10 ro'yxatda; 1.2.3.77 dan so'rov → zonada, AUTO_NETWORK IN; bitlar OR bilan", async () => {
    await office();
    const op = await staffUser('OPERATOR');
    await req(op.id, '09:05', '1.2.3.77');
    const r = await flushActivity();
    expect(r.keys).toBe(1);
    expect(r.autoIn).toBe(1);
    let ms = await marksOf(op.id);
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({
      kind: 'IN',
      method: 'AUTO_NETWORK',
      ip: '1.2.3.77',
      deviceType: 'WEB',
    });
    expect(ms[0]!.at).toEqual(at(todayLocal(), '09:05'));
    await req(op.id, '11:00', '1.2.3.77');
    await flushActivity();
    const b = await prisma.$queryRaw<Array<{ n: number; inZone: boolean; zoneReason: string }>>`
      SELECT length(replace(minutes::text, '0', ''))::int AS n, "inZone", "zoneReason"::text AS "zoneReason"
      FROM "ActivityBucket" WHERE "userId" = ${op.id}::uuid`;
    expect(b).toEqual([{ n: 2, inZone: true, zoneReason: 'CONFIGURED_NETWORK' }]);
    ms = await marksOf(op.id);
    expect(ms).toHaveLength(1);
    // Qayta flush (bo'sh) — hech narsa o'zgarmaydi.
    expect((await flushActivity()).keys).toBe(0);
  });

  it("ro'yxatdan tashqari 5.6.7.8: A 09:10, B 09:40 kompyuterdan → o'rganiladi, IN 09:10 va 09:40 (AUTO_LEARNED); 5.6.7.9 o'rganilmaydi", async () => {
    await office();
    const a = await staffUser('OPERATOR');
    const b = await staffUser('OPERATOR');
    const c = await staffUser('OPERATOR');
    await req(a.id, '09:10', '5.6.7.8');
    await flushActivity();
    expect(await marksOf(a.id)).toHaveLength(0);
    await req(b.id, '09:40', '5.6.7.8');
    await req(c.id, '09:20', '5.6.7.9');
    const r = await flushActivity();
    expect(r.learned).toEqual([{ date: todayLocal(), ip: '5.6.7.8' }]);
    const ma = await marksOf(a.id);
    const mb = await marksOf(b.id);
    expect(ma.map((m) => [m.method, m.at.getTime()])).toEqual([
      ['AUTO_LEARNED', at(todayLocal(), '09:10').getTime()],
    ]);
    expect(mb.map((m) => [m.method, m.at.getTime()])).toEqual([
      ['AUTO_LEARNED', at(todayLocal(), '09:40').getTime()],
    ]);
    expect(await marksOf(c.id)).toHaveLength(0);
    const learned = await prisma.learnedOfficeNetwork.findMany();
    expect(learned.map((l) => [l.ip, l.reason])).toEqual([['5.6.7.8', 'TWO_COMPUTERS']]);
  });

  it("ikki xodim telefondan bitta IP'dan → o'rganilmaydi; 06:30 dagi faollik ham kirmaydi", async () => {
    await office();
    const a = await staffUser('OPERATOR');
    const b = await staffUser('OPERATOR');
    const c = await staffUser('OPERATOR');
    const d = await staffUser('OPERATOR');
    await req(a.id, '09:00', '8.8.8.8', 'MOBILE');
    await req(b.id, '09:05', '8.8.8.8', 'MOBILE');
    await req(c.id, '06:30', '9.9.9.9');
    await req(d.id, '06:31', '9.9.9.9');
    const r = await flushActivity();
    expect(r.learned).toEqual([]);
    expect(await prisma.attendanceMark.count()).toBe(0);
  });

  it("avtomatik IN 09:30; keyin 09:12 faollik topilsa → 09:12 ga suriladi; qo'lda IN surilmaydi", async () => {
    await office();
    const a = await staffUser('OPERATOR');
    const b = await staffUser('OPERATOR');
    await req(a.id, '09:30', '1.2.3.5');
    await mark(b.id, todayLocal(), '09:30', 'IN', 'MANUAL_NETWORK');
    await req(b.id, '09:45', '1.2.3.5');
    await flushActivity();
    expect((await marksOf(a.id))[0]!.at).toEqual(at(todayLocal(), '09:30'));
    await req(a.id, '09:12', '1.2.3.5');
    await req(b.id, '09:12', '1.2.3.5');
    await flushActivity();
    const ma = await marksOf(a.id);
    expect(ma).toHaveLength(1);
    expect(ma[0]!.at).toEqual(at(todayLocal(), '09:12'));
    const mb = await marksOf(b.id);
    expect(mb.map((m) => [m.method, m.at.getTime()])).toEqual([
      ['MANUAL_NETWORK', at(todayLocal(), '09:30').getTime()],
    ]);
  });

  it("admin o'chirgan avtomatik IN qayta paydo bo'lmaydi", async () => {
    await office();
    const a = await staffUser('OPERATOR');
    await mark(a.id, todayLocal(), '09:30', 'IN', 'AUTO_NETWORK', new Date());
    await req(a.id, '09:10', '1.2.3.5');
    await flushActivity();
    const ms = await marksOf(a.id);
    expect(ms).toHaveLength(1);
    expect(ms[0]!.deletedAt).not.toBeNull();
  });

  it("zona sozlanmagan: har qanday IP'dagi birinchi harakat AUTO_ANY IN", async () => {
    const a = await staffUser('COURIER');
    await req(a.id, '08:50', '100.1.1.1', 'MOBILE');
    await flushActivity();
    const ms = await marksOf(a.id);
    expect(ms.map((m) => m.method)).toEqual(['AUTO_ANY']);
    const b = await prisma.activityBucket.findFirstOrThrow({ where: { userId: a.id } });
    expect(b.zoneReason).toBe('NO_ZONE');
  });

  it('tashqi faollik: message.sent (USER) → MESSAGE; avtomatik xabar yozilmaydi; call.completed → 2 nuqta', async () => {
    const op = await staffUser('OPERATOR');
    const t = at(todayLocal(), '10:00');
    const base = {
      clientId: op.id,
      dealId: null,
      segment: 'RETAIL' as const,
      channel: null,
      accountId: null,
    };
    await domainEvents.emit('message.sent', {
      ...base,
      messageId: 'm1',
      authorType: 'USER',
      userId: op.id,
      at: t.toISOString(),
    });
    await domainEvents.emit('message.sent', {
      ...base,
      messageId: 'm2',
      authorType: 'AI',
      userId: null,
      at: at(todayLocal(), '10:30').toISOString(),
    });
    await domainEvents.emit('message.sent', {
      ...base,
      messageId: 'm3',
      authorType: 'USER',
      userId: op.id,
      purpose: 'FORM_SMS',
      at: at(todayLocal(), '10:40').toISOString(),
    });
    await domainEvents.emit('call.completed', {
      callId: 'c1',
      clientId: op.id,
      segment: 'RETAIL',
      userId: op.id,
      direction: 'OUT',
      result: 'ANSWERED',
      talkSec: 3000,
      startedAt: at(todayLocal(), '11:00').toISOString(),
      endedAt: at(todayLocal(), '11:50').toISOString(),
    } as never);
    await flushActivity();
    const rows = await prisma.$queryRaw<
      Array<{ kind: string; bits: string; inZone: boolean | null }>
    >`
      SELECT kind::text, minutes::text AS bits, "inZone" FROM "ActivityBucket" WHERE "userId" = ${op.id}::uuid ORDER BY kind`;
    expect(rows.map((r) => r.kind).sort()).toEqual(['CALL', 'MESSAGE']);
    const ones = (s: string) => [...s].flatMap((c, i) => (c === '1' ? [i] : []));
    expect(ones(rows.find((r) => r.kind === 'MESSAGE')!.bits)).toEqual([mm('10:00')]);
    expect(ones(rows.find((r) => r.kind === 'CALL')!.bits)).toEqual(range('11:00', '11:50'));
    expect(rows.every((r) => r.inZone === null)).toBe(true);
    // 50 daqiqalik qo'ng'iroq ish vaqtiga to'liq kiradi.
    const d = await attendanceDays(actorFor(op), { month: todayLocal().slice(0, 7) });
    const today = d.days.find((x) => x.date === todayLocal())!;
    expect(today.workedMinutes).toBeGreaterThanOrEqual(50);
    expect(today.firstAt).toEqual(at(todayLocal(), '10:00'));
  });

  it("ping: radius ichida GPS faollik va WEB IP o'rganiladi (GPS_CONFIRMED); daqiqasiga 1 ta", async () => {
    await setSettings({
      'attendance.officeLocations': [{ id: 'L1', name: "Do'kon", lat: 41.3, lng: 69.2 }],
    });
    const op = await staffUser('OPERATOR');
    const actor = { ...actorFor(op), ip: '::ffff:44.44.44.44' };
    await ping(actor, { lat: 41.3005, lng: 69.2, accuracyM: 20 });
    await ping(actor, { lat: 41.3005, lng: 69.2 });
    expect(await redis.keys(`act:*:${op.id}:GPS:*`)).toHaveLength(1);
    const l = await prisma.learnedOfficeNetwork.findMany();
    expect(l.map((x) => [x.ip, x.reason])).toEqual([['44.44.44.44', 'GPS_CONFIRMED']]);
    // Uzoqdan ping hech narsa yozmaydi.
    const far = await staffUser('OPERATOR');
    await ping({ ...actorFor(far), ip: '5.5.5.5' }, { lat: 42, lng: 69.2 });
    expect(await redis.keys(`act:*:${far.id}:*`)).toHaveLength(0);
  });
});

describe('avtomatik ketdi va qotirish (5.8.5)', () => {
  it("kecha IN qolgan → zonadagi oxirgi faollik bilan OUT; faollik bo'lmasa IN vaqti bilan; 3 kun", async () => {
    await office();
    const a = await staffUser('OPERATOR');
    const b = await staffUser('OPERATOR');
    const y = dayOffset(-1);
    await mark(a.id, y, '09:00', 'IN', 'AUTO_NETWORK');
    await activity(a.id, y, [...range('09:00', '09:10'), mm('18:30')], { sourceKey: '1.2.3.77' });
    await activity(a.id, y, [mm('21:00')], { kind: 'MESSAGE' }); // zonasiz — hisobga olinmaydi
    for (const d of [-1, -2, -3]) await mark(b.id, dayOffset(d), '10:00', 'IN', 'ADMIN');
    const r = await autoCloseAttendance();
    expect(r.closed).toBe(4);
    const outA = (await marksOf(a.id, y)).at(-1)!;
    expect(outA).toMatchObject({ kind: 'OUT', method: 'AUTO_CLOSE' });
    expect(outA.at).toEqual(at(y, '18:30'));
    for (const d of [-1, -2, -3]) {
      const out = (await marksOf(b.id, dayOffset(d))).at(-1)!;
      expect(out.kind).toBe('OUT');
      expect(out.at).toEqual(at(dayOffset(d), '10:00'));
    }
    // Qayta ishga tushirish — takror OUT yo'q.
    expect((await autoCloseAttendance()).closed).toBe(0);
    // Bugungi ochiq IN yopilmaydi.
    await mark(a.id, todayLocal(), '09:00', 'IN', 'AUTO_NETWORK');
    expect((await autoCloseAttendance()).closed).toBe(0);
  });

  it("kun qotirilgach do'kon IP'si o'chirilsa, o'tgan kun natijasi o'zgarmaydi", async () => {
    await office();
    const a = await staffUser('OPERATOR');
    const y = dayOffset(-1);
    await activity(a.id, y, range('09:00', '12:00'), {
      sourceKey: '1.2.3.77',
      inZone: false,
      zoneReason: null,
    });
    await autoCloseAttendance(); // tasniflaydi (CONFIGURED) va qotiradi
    const before = await prisma.activityBucket.findFirstOrThrow({ where: { userId: a.id } });
    expect(before).toMatchObject({ inZone: true, zoneReason: 'CONFIGURED_NETWORK', frozen: true });
    await setSettings({ 'attendance.officeNetworks': [NET('9.9.9.1')] });
    await writeActivity({
      userId: a.id,
      at: at(y, '13:00'),
      kind: 'REQUEST',
      sourceKey: '1.2.3.77',
    });
    await autoCloseAttendance();
    const after = await prisma.activityBucket.findFirstOrThrow({ where: { userId: a.id } });
    expect(after).toMatchObject({ inZone: true, zoneReason: 'CONFIGURED_NETWORK', frozen: true });
    // Qotirilgan qatorga yangi bit qo'shilmaydi.
    expect(after.updatedAt).toEqual(before.updatedAt);
  });

  it("tozalash: 400 kundan eski faollik o'chadi; registrda 5.activity", async () => {
    const a = await staffUser('OPERATOR');
    await activity(a.id, dayOffset(-401), [600]);
    await activity(a.id, dayOffset(-399), [600]);
    expect(await cleanupActivity()).toBe(1);
    expect(await prisma.activityBucket.count()).toBe(1);
    expect(listCleanupJobs().find((j) => j.key === '5.activity')).toMatchObject({
      module: 5,
      everyHours: 24,
    });
    // Admin uchun recordActivity yozmaydi.
    const admin = await createUser({ role: 'ADMIN' });
    const { recordActivity } = await import('./activity.js');
    await recordActivity({ userId: admin.id, at: new Date(), kind: 'EXTERNAL', source: 'x' });
    expect(await redis.keys(`act:*:${admin.id}:*`)).toHaveLength(0);
  });
});
