import { describe, expect, it } from 'vitest';
import { mergeLines } from './cart';
import { availableCount, isNegative } from './format';
import { detectShopLocale } from './locale';
import { matchPath } from './routing';

describe('do‘kon yordamchilari', () => {
  it('mergeLines: bir xil tovar yig‘iladi, son ≤ 999', () => {
    expect(
      mergeLines([
        { productId: 'a', qty: 2 },
        { productId: 'b', qty: 1 },
        { productId: 'a', qty: 998 },
      ]),
    ).toEqual([
      { productId: 'a', qty: 999 },
      { productId: 'b', qty: 1 },
    ]);
  });

  it('availableCount: aniq son yoki tugagan', () => {
    expect(availableCount('7.000')).toBe('7');
    expect(availableCount('2.500')).toBe('2.5');
    expect(availableCount('0.000')).toBeNull();
    expect(availableCount('-1')).toBeNull();
    expect(availableCount(undefined)).toBeNull();
    expect(isNegative('-10.00')).toBe(true);
  });

  it('matchPath va til', () => {
    expect(matchPath('p/:id', 'p/abc')).toEqual({ id: 'abc' });
    expect(matchPath('p/:id', 'p')).toBeNull();
    expect(matchPath('orders/:id', 'orders/1/x')).toBeNull();
    expect(detectShopLocale(['ru-RU', 'uz'])).toBe('ru');
    expect(detectShopLocale(['en-US'])).toBe('uz');
  });
});
