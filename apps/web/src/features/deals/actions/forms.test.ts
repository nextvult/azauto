import { describe, expect, it } from 'vitest';
import { amountFormSchema, normalizeMoneyInput } from './forms';

describe('normalizeMoneyInput (A-08)', () => {
  it.each([
    ['1 250 000', '1250000'],
    ['1250000,50', '1250000.50'],
    ['1 250 000,5', '1250000.5'],
    ['150000.50', '150000.50'],
    ['  42 ', '42'],
    ['', ''],
    // Noaniq yozuvlar o'zgarishsiz qoladi — sxema rad etadi.
    ['1,250,000', '1,250,000'],
    ['1.250,50', '1.250,50'],
  ])('%j → %j', (raw, out) => {
    expect(normalizeMoneyInput(raw)).toBe(out);
  });

  it('sxema: bo`sh — "", to`g`ri formatlar — backend ko`rinishi, noaniq — xato', () => {
    expect(amountFormSchema.parse({ amount: '' })).toEqual({ amount: '' });
    expect(amountFormSchema.parse({ amount: '1 000,25' })).toEqual({ amount: '1000.25' });
    expect(amountFormSchema.safeParse({ amount: '1,250,000' }).success).toBe(false);
    expect(amountFormSchema.safeParse({ amount: '12abc' }).success).toBe(false);
    expect(amountFormSchema.safeParse({ amount: '1,234' }).success).toBe(false);
  });
});
