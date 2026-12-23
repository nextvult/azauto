import { describe, expect, it } from 'vitest';
import {
  digits,
  EMPTY_FILTERS,
  formatAmount,
  initials,
  isDateInvalid,
  serviceKey,
  toIsoDate,
  toRequestFilters,
} from './logic';

describe('payments logic', () => {
  it('formatAmount: guruhlab, kasr faqat noldan farq qilsa', () => {
    expect(formatAmount('3400000.00')).toBe('3 400 000');
    expect(formatAmount('120.5')).toBe('120,50');
    expect(formatAmount('999.05')).toBe('999,05');
    expect(formatAmount('abc')).toBe('abc');
  });

  it('digits: faqat raqamlar, bosh nollarsiz', () => {
    expect(digits("300 000 so'm")).toBe('300000');
    expect(digits('007')).toBe('7');
    expect(digits('')).toBe('');
  });

  it("toIsoDate: kk.oo.yyyy → yyyy-mm-dd, mavjud bo'lmagan sana null", () => {
    expect(toIsoDate('9.12.2026')).toBe('2026-12-09');
    expect(toIsoDate('31.02.2026')).toBeNull();
    expect(toIsoDate('2026-12-09')).toBeNull();
    expect(isDateInvalid('')).toBe(false);
    expect(isDateInvalid('99.99.9999')).toBe(true);
  });

  it("toRequestFilters: bo'sh va noto'g'ri qiymatlar yuborilmaydi", () => {
    expect(toRequestFilters(EMPTY_FILTERS, '')).toEqual({
      q: undefined,
      amount: undefined,
      status: undefined,
      match: undefined,
      from: undefined,
      to: undefined,
    });
    expect(
      toRequestFilters(
        { q: 'x', amount: '0', from: '01.12.2026', to: 'xx', status: 'NEW', match: 'MISMATCH' },
        'Ali',
      ),
    ).toEqual({
      q: 'Ali',
      amount: undefined,
      status: 'NEW',
      match: 'MISMATCH',
      from: '2026-12-01',
      to: undefined,
    });
  });

  it('serviceKey va initials', () => {
    expect(serviceKey('PAYME')).toBe('service.PAYME');
    expect(serviceKey('Humo')).toBeNull();
    expect(serviceKey(null)).toBeNull();
    expect(initials('Rustam Ergashev Aka')).toBe('RE');
    expect(initials('')).toBe('');
  });
});
