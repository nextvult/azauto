import { beforeEach, describe, expect, it } from 'vitest';
import { actorFor } from '../../../test/actor.js';
import { resetStaff, resetStaffPort, staffUser, todayLocal } from '../../../test/staff.js';
import { redis } from '../../lib/redis.js';
import { shift } from '../../lib/shift.js';
import { staff } from '../../lib/staff.js';
import * as contract from './staff.contract.js';

beforeEach(resetStaff);

describe('5-modul shartnomasi (S.3.6)', () => {
  it("lib/staff porti: ulanmagan holatda bo'sh, registerStaff'dan keyin haqiqiy servis", async () => {
    const op = await staffUser('OPERATOR', { weeklyDaysOff: [] });
    resetStaffPort();
    expect(await staff.getTodayAttendance([op.id])).toEqual(new Map());
    await staff.recordActivity({ userId: op.id, at: new Date(), kind: 'MESSAGE' });
    expect(await redis.keys('act:*')).toEqual([]);
    resetStaff(); // registerStaffPort({ getTodayAttendance, recordActivity })
    expect((await staff.getTodayAttendance([op.id])).get(op.id)!.state).toBe('NOT_ARRIVED');
    await staff.recordActivity({
      userId: op.id,
      at: new Date(),
      kind: 'EXTERNAL',
      source: 'masterBot',
      inZone: true,
    });
    // Zonadagi tashqi faollik alohida kalitda (`extz:`), zonasizi (`ext:`) yozilmagan.
    const keys = await redis.keys(`act:${todayLocal()}:${op.id}:EXTERNAL:*`);
    expect(keys).toEqual([`act:${todayLocal()}:${op.id}:EXTERNAL:extz:masterBot`]);
  });

  it('kanonik eksportlar va lib/shift provayderi bir xil natija beradi', async () => {
    const op = await staffUser('OPERATOR', { weeklyDaysOff: [], start: '00:00', end: '23:59' });
    const now = new Date();
    expect(await shift.isOnShift(op.id, now)).toBe(await contract.isOnShift(op.id, now));
    expect(await contract.filterOnShift([op.id], now)).toEqual(
      await shift.filterOnShift([op.id], now),
    );
    const w = await contract.getWorkDay(op.id, todayLocal());
    expect(w).toMatchObject({ employed: true, isDayOff: false, dailyNormMinutes: 1379 });
    expect(typeof contract.attendanceService.checkIn).toBe('function');
    expect(typeof contract.attendanceReminders.teamDigest).toBe('function');
    expect((await contract.listDayOffOptions(op.id, actorFor(op)))[0]).not.toBe(todayLocal());
  });
});
