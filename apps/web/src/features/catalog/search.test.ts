import { describe, expect, it } from 'vitest';
import { CATALOG_DEMO } from './demo';
import { filterCatalog, findOeLink, groupItems, matchesText, money } from './search';
import type { VehicleFilter } from './types';

const items = CATALOG_DEMO.items;
const vehicle: VehicleFilter = { make: 'Chevrolet', model: 'Cobalt', year: '2020', axle: 'front' };
const codes = (list: { code: string }[]) => list.map((i) => i.code);

describe('katalog qidiruvi', () => {
  it("raqam bo'yicha: bo'sh joy va tire farq qilmaydi, kross raqam ham topiladi", () => {
    expect(codes(filterCatalog(items, 'number', '58101 1MA00', vehicle))).toEqual([
      'D1660',
      '58101-1MA00',
    ]);
    expect(codes(filterCatalog(items, 'number', 'sp1166', vehicle))).toEqual(['D1660']);
    expect(matchesText(items[0]!, '')).toBe(true);
  });

  it("mashina bo'yicha: model, yil oralig'i va o'q", () => {
    expect(codes(filterCatalog(items, 'vehicle', '', vehicle))).toEqual(['D1660', '58101-1MA00']);
    expect(codes(filterCatalog(items, 'vehicle', '', { ...vehicle, axle: 'rear' }))).toEqual([
      'D1662',
    ]);
    expect(
      codes(filterCatalog(items, 'vehicle', '', { ...vehicle, model: 'Tracker', year: '2018' })),
    ).toEqual([]);
  });

  it("guruhlar tartibi va bo'sh guruh tashlanadi", () => {
    const g = groupItems(filterCatalog(items, 'number', 'Cobalt', vehicle));
    expect(g.map(([k, l]) => [k, l.length])).toEqual([
      ['own', 1],
      ['factory', 1],
      ['erp', 1],
    ]);
    expect(groupItems([])).toEqual([]);
  });

  it("OE bog'lanishi va pul formati", () => {
    expect(findOeLink(CATALOG_DEMO.oeLinks, '58101-1MA00')?.code).toBe('D1660');
    expect(findOeLink(CATALOG_DEMO.oeLinks, 'Cobalt')).toBeUndefined();
    expect(money(12480)).toBe('12 480');
  });
});
