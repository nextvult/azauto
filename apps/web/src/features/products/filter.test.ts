import { describe, expect, it } from 'vitest';
import { PRODUCTS_DEMO } from './demo';
import { csvCell, EMPTY_FILTERS, filterProducts, stockLevel, toCsv, usd } from './filter';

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
      'MN-2220;Old kolodka MONAER D1660;MONAER;"Cobalt, Gentra";42;185000;12.5;D1660;15-dek 09:15',
    );
  });

  it("CSV: formula in'eksiyasi zararsizlanadi, maxsus belgilar ekranlanadi", () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
    expect(csvCell('+1+2')).toBe("'+1+2");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\t=1')).toBe("'\t=1");
    expect(csvCell('\r=1')).toBe('"\'\r=1"');
    // Oddiy matn va sonlar (manfiy ham) o'zgarmaydi.
    expect(csvCell('MN-2220')).toBe('MN-2220');
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(csvCell('a,b')).toBe('"a,b"');
  });
});
