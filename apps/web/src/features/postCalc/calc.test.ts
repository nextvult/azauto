import { describe, expect, it } from 'vitest';
import { POST_CALC_DEMO } from './demo';
import { findTariff, formatSum, formatWeight, parseWeight, stepWeight } from './calc';

const T = POST_CALC_DEMO.tariffs;

describe('pochta hisoblash', () => {
  it('oraliqni topadi, chegarada pastki oraliq olinadi', () => {
    expect(findTariff(T, 1.8)?.price).toBe(38000);
    expect(findTariff(T, 1)?.price).toBe(30000);
    expect(findTariff(T, 0.1)?.price).toBe(25000);
    expect(findTariff(T, 30)?.price).toBe(140000);
    expect(findTariff(T, 31)).toBeNull();
    expect(findTariff(T, 0)).toBeNull();
    expect(findTariff(T, Number.NaN)).toBeNull();
  });
  it("vergul va nuqtani o'qiydi", () => {
    expect(parseWeight('1,8')).toBe(1.8);
    expect(parseWeight('2.5')).toBe(2.5);
    expect(parseWeight('abc')).toBeNaN();
    expect(parseWeight('')).toBeNaN();
  });
  it('qadam 0,1 dan kam bo‘lmaydi va formatlaydi', () => {
    expect(stepWeight(0.3, -0.5)).toBe(0.1);
    expect(stepWeight(1.8, 0.5)).toBe(2.3);
    expect(stepWeight(Number.NaN, 0.5)).toBe(0.5);
    expect(formatWeight(2.3)).toBe('2,3');
    expect(formatSum(140000)).toBe('140 000');
  });
  it("ko'rsatilgan og'irlik va tarif bitta qiymatdan (F-10)", () => {
    expect(formatWeight(parseWeight('1,04'))).toBe('1,04');
    expect(findTariff(T, parseWeight('1,04'))?.price).toBe(38000);
    expect(formatWeight(parseWeight('30,01'))).toBe('30,01');
    expect(findTariff(T, parseWeight('30,01'))).toBeNull();
    expect(formatWeight(parseWeight('0,01'))).toBe('0,01');
    expect(formatWeight(parseWeight('1,0004'))).toBe('1');
    expect(findTariff(T, parseWeight('1,0004'))?.price).toBe(30000);
    expect(stepWeight(1.04, 0.5)).toBe(1.54);
  });
});
