import { describe, expect, it } from 'vitest';
import { columnOf, defaultDueAt, dueLabel, presetDueAt } from './due';
import { NOW, TOMORROW } from './testing/factories';

const TZ = 'Asia/Tashkent';
const now = new Date(NOW); // 14:12 Toshkent
const ctx = { now, timeZone: TZ, locale: 'uz' };

describe('F.8.2 due: muddat yozuvi va ustun', () => {
  it('T5: bugun / ertaga / sana (kompaniya zonasida)', () => {
    expect(dueLabel('2026-12-14T18:30:00.000Z', ctx)).toEqual({ kind: 'today', time: '23:30' });
    // 00:10 ertaga Toshkent = 19:10Z
    expect(dueLabel('2026-12-14T19:10:00.000Z', ctx)).toEqual({ kind: 'tomorrow', time: '00:10' });
    const far = dueLabel('2026-12-20T05:00:00.000Z', ctx);
    expect(far).toEqual({ kind: 'date', date: '20.12', time: '10:00' });
    // Ruschada ham «dd.mm»; zona chegarasi: 21.12 00:30 Toshkent = 20.12 19:30Z.
    expect(dueLabel('2026-12-20T19:30:00.000Z', { ...ctx, locale: 'ru' })).toEqual({
      kind: 'date',
      date: '21.12',
      time: '00:30',
    });
  });

  it("T6: ustun server `now` va `tomorrowStartsAt` bo'yicha (3.28: 23:45 bugun, 00:10 keyingi, 23:00 o'tgan)", () => {
    const b = { now: '2026-12-14T18:30:00.000Z', tomorrowStartsAt: TOMORROW };
    expect(columnOf('2026-12-14T18:45:00.000Z', b)).toBe('today');
    expect(columnOf('2026-12-14T19:10:00.000Z', b)).toBe('upcoming');
    expect(columnOf('2026-12-14T18:00:00.000Z', b)).toBe('overdue');
  });

  it("T7: tezkor muddatlar standart vaqtda; «bugun»da vaqt o'tgan bo'lsa 1 soat keyin, bugundan chiqmaydi", () => {
    const o = { now, timeZone: TZ, defaultTime: '18:00' };
    expect(presetDueAt('today', o)).toBe('2026-12-14T13:00:00.000Z');
    expect(presetDueAt('tomorrow', o)).toBe('2026-12-15T13:00:00.000Z');
    expect(presetDueAt('in3days', o)).toBe('2026-12-17T13:00:00.000Z');
    expect(presetDueAt('nextWeek', o)).toBe('2026-12-21T13:00:00.000Z');
    // 14:00 o'tib ketgan: +1 soat
    expect(presetDueAt('today', { ...o, defaultTime: '14:00' })).toBe('2026-12-14T10:12:00.000Z');
    // 23:30: +1 soat ertaga bo'lardi, 23:59 bilan cheklanadi
    const late = new Date('2026-12-14T18:30:00.000Z');
    expect(presetDueAt('today', { now: late, timeZone: TZ, defaultTime: '14:00' })).toBe(
      '2026-12-14T18:59:00.000Z',
    );
  });

  it("T8: yangi vazifa standart muddati: bugun, o'tgan bo'lsa ertaga", () => {
    expect(defaultDueAt({ now, timeZone: TZ, defaultTime: '18:00' })).toBe(
      '2026-12-14T13:00:00.000Z',
    );
    expect(defaultDueAt({ now, timeZone: TZ, defaultTime: '14:00' })).toBe(
      '2026-12-15T09:00:00.000Z',
    );
  });
});
