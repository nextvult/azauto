import { describe, expect, it } from 'vitest';
import { columnOf, defaultDueAt, dueLabel, dueRelative, presetDueAt } from './due';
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
    expect(far).toEqual({ kind: 'date', date: '20.12', day: 20, month: 12, time: '10:00' });
    // Ruschada ham «dd.mm»; zona chegarasi: 21.12 00:30 Toshkent = 20.12 19:30Z.
    expect(dueLabel('2026-12-20T19:30:00.000Z', { ...ctx, locale: 'ru' })).toEqual({
      kind: 'date',
      date: '21.12',
      day: 21,
      month: 12,
      time: '00:30',
    });
    // kecha (Toshkent 13.12 18:00 = 13:00Z)
    expect(dueLabel('2026-12-13T13:00:00.000Z', ctx)).toEqual({ kind: 'yesterday', time: '18:00' });
  });

  it("T5b: qolgan/o'tgan vaqt (maket ikkinchi qatori)", () => {
    // now = 14:12 Toshkent (09:12Z)
    expect(dueRelative('2026-12-14T04:40:00.000Z', ctx)).toEqual({
      kind: 'agoHourMin',
      h: 4,
      m: 32,
    });
    expect(dueRelative('2026-12-14T09:00:00.000Z', ctx)).toEqual({ kind: 'agoMin', m: 12 });
    expect(dueRelative('2026-12-13T13:00:00.000Z', ctx)).toEqual({ kind: 'agoHour', h: 20 });
    expect(dueRelative('2026-12-12T05:00:00.000Z', ctx)).toEqual({ kind: 'agoDays', d: 2 });
    expect(dueRelative('2026-12-14T09:22:00.000Z', ctx)).toEqual({ kind: 'inMin', m: 10 });
    expect(dueRelative('2026-12-14T10:52:00.000Z', ctx)).toEqual({
      kind: 'leftHourMin',
      h: 1,
      m: 40,
    });
    expect(dueRelative('2026-12-15T05:00:00.000Z', ctx)).toBeNull();
    expect(dueRelative('2026-12-17T05:00:00.000Z', ctx)).toEqual({ kind: 'inDays', d: 3 });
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
    // D-09: soniyali «hozir» daqiqaga yaxlitlanadi (forma daqiqa aniqligida)
    const odd = new Date('2026-12-14T10:12:34.567Z');
    expect(presetDueAt('today', { now: odd, timeZone: TZ, defaultTime: '14:00' })).toBe(
      '2026-12-14T11:12:00.000Z',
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
