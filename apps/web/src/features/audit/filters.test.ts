import { describe, expect, it } from 'vitest';
import { hasActiveFilters, parseFilters, serializeFilters, toRequestFilters } from './filters';

const ACTOR = '0190a5d2-1c3b-7d4e-8f12-3456789abcde';

describe('audit filtrlari (URL)', () => {
  it("to'g'ri qiymatlar o'qiladi va qayta yoziladi", () => {
    const f = parseFilters(
      new URLSearchParams(
        `actorId=${ACTOR}&action=user.create&entityType=User&entityId=abc&from=2026-12-01&to=2026-12-02`,
      ),
    );
    expect(f).toEqual({
      actorId: ACTOR,
      action: 'user.create',
      entityType: 'User',
      entityId: 'abc',
      from: '2026-12-01',
      to: '2026-12-02',
    });
    expect(parseFilters(serializeFilters(f))).toEqual(f);
    expect(hasActiveFilters(f)).toBe(true);
  });

  it("noto'g'ri uuid va sana tashlab yuboriladi (backend 400 qaytarmasin)", () => {
    const f = parseFilters(new URLSearchParams('actorId=123&from=2026-13-40&to=bugun&action= '));
    expect(f).toEqual({});
    expect(hasActiveFilters(f)).toBe(false);
  });

  it("so'rov parametrlari: sana kompaniya zonasida", () => {
    expect(
      toRequestFilters({ from: '2026-12-01', to: '2026-12-01', action: 'a' }, 'Asia/Tashkent'),
    ).toEqual({
      action: 'a',
      from: '2026-11-30T19:00:00.000Z',
      to: '2026-12-01T18:59:59.999Z',
    });
  });
});
