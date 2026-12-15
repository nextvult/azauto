import { describe, expect, it } from 'vitest';
import { addDays, fromInputValue, localDay, toInputValue, zonedToUtc } from './zoned';

const TZ = 'Asia/Tashkent';

describe('F.8.2 zoned: kompaniya vaqt zonasi', () => {
  it("T1: UTC → zona bo'yicha kun va datetime-local qiymati", () => {
    // 23:30 Toshkent = 18:30Z
    expect(localDay('2026-12-14T18:30:00.000Z', TZ)).toBe('2026-12-14');
    expect(localDay('2026-12-14T19:10:00.000Z', TZ)).toBe('2026-12-15');
    expect(toInputValue('2026-12-14T09:00:00.000Z', TZ)).toBe('2026-12-14T14:00');
  });

  it("T2: datetime-local qiymati zona bo'yicha UTC ga qaytadi (aylana)", () => {
    expect(fromInputValue('2026-12-14T14:00', TZ)).toBe('2026-12-14T09:00:00.000Z');
    expect(fromInputValue(toInputValue('2026-06-01T03:45:00.000Z', TZ), TZ)).toBe(
      '2026-06-01T03:45:00.000Z',
    );
  });

  it("T3: noto'g'ri qiymat → undefined; noma'lum zona UTC deb olinadi", () => {
    expect(fromInputValue('', TZ)).toBeUndefined();
    expect(fromInputValue('2026-12-14', TZ)).toBeUndefined();
    expect(zonedToUtc('xato', '14:00', TZ)).toBeUndefined();
    expect(fromInputValue('2026-12-14T14:00', 'Yo/Q')).toBe('2026-12-14T14:00:00.000Z');
  });

  it("T4: kunga kun qo'shish oy chegarasidan o'tadi", () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});
