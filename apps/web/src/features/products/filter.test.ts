import { describe, expect, it } from 'vitest';
import { PRODUCTS_DEMO } from './demo';
import { EMPTY_FILTERS, filterProducts, stockLevel, toCsv, usd } from './filter';

const list = PRODUCTS_DEMO.products;

describe('tovar filtri', () => {
  it('qidiruv, brend, guruh va «Qoldiqda bor»', () => {
    expect(filterProducts(list, EMPTY_FILTERS)).toHaveLength(16);
    expect(filterProducts(list, { ...EMPTY_FILTERS, q: 'd1660' }).map((p) => p.code)).toEqual([
      'MN-2220',
      'NB-5521',
      'TR-9120',
    ]);
    expect(filterProducts(list, { ...EMPTY_FILTERS, brand: 'Brembo' })).toHaveLength(2);
    expect(filterProducts(list, { ...EMPTY_FILTERS, group: 'filters' })).toHaveLength(3);
    expect(filterProducts(list, { ...EMPTY_FILTERS, inStock: true })).toHaveLength(13);
  });

  it('qoldiq darajasi, dollar va CSV', () => {
    expect([0, 3, 4].map(stockLevel)).toEqual(['out', 'low', 'ok']);
    expect(usd(12.5)).toBe('$12.5');
    const csv = toCsv(list.slice(0, 1), ['Kod', 'Nomi']);
    expect(csv.split('\n')[1]).toBe(
      'MN-2220;Old kolodka MONAER D1660;MONAER;Cobalt, Gentra;42;185000;12.5;D1660;15-dek 09:15',
    );
  });
});
