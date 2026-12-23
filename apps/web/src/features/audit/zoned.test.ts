import { describe, expect, it } from 'vitest';
import { zonedDayBoundary } from './zoned';

describe('zonedDayBoundary', () => {
  it('kun boshi va oxiri kompaniya zonasida UTC ga aylanadi', () => {
    expect(zonedDayBoundary('2026-12-01', 'Asia/Tashkent', 'start')).toBe(
      '2026-11-30T19:00:00.000Z',
    );
    expect(zonedDayBoundary('2026-12-01', 'Asia/Tashkent', 'end')).toBe('2026-12-01T18:59:59.999Z');
    expect(zonedDayBoundary('2026-12-01', 'America/New_York', 'start')).toBe(
      '2026-12-01T05:00:00.000Z',
    );
  });

  it("yoz vaqti o'tishida (DST) ham to'g'ri", () => {
    expect(zonedDayBoundary('2026-07-01', 'America/New_York', 'start')).toBe(
      '2026-07-01T04:00:00.000Z',
    );
  });

  it("noma'lum zona UTC deb olinadi, noto'g'ri sana undefined", () => {
    expect(zonedDayBoundary('2026-12-01', 'Not/AZone', 'start')).toBe('2026-12-01T00:00:00.000Z');
    expect(zonedDayBoundary('2026-12-1', 'UTC', 'start')).toBeUndefined();
  });
});
