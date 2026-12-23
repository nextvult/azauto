import { describe, expect, it } from 'vitest';
import { diffConflicts, isSameValue } from './conflict';

type Rec = {
  name: string;
  region: string | null;
  phones: string[];
  extra: Record<string, unknown>;
};

const base: Rec = { name: 'Ali', region: 'Toshkent', phones: ['+998901112233'], extra: { a: 1 } };

describe('diffConflicts (F.11.5)', () => {
  it("server o'zgarmagan maydon — ziddiyat yo'q", () => {
    expect(diffConflicts<Rec>({ name: 'Vali' }, base, base)).toEqual([]);
  });

  it("boshqa xodim BOSHQA maydonni o'zgartirgan — ziddiyat yo'q (avtomatik birlashtirish)", () => {
    expect(diffConflicts<Rec>({ name: 'Vali' }, base, { ...base, region: 'Xiva' })).toEqual([]);
  });

  it("boshqa xodim XUDDI SHU maydonni boshqacha o'zgartirgan — ziddiyat", () => {
    expect(diffConflicts<Rec>({ name: 'Vali' }, base, { ...base, name: 'Hasan' })).toEqual([
      { field: 'name', mine: 'Vali', theirs: 'Hasan' },
    ]);
  });

  it("ikkalasi bir xil qiymat yozgan — ziddiyat yo'q", () => {
    expect(diffConflicts<Rec>({ name: 'Vali' }, base, { ...base, name: 'Vali' })).toEqual([]);
  });

  it("massiv va obyekt qiymatlar tuzilma bo'yicha solishtiriladi", () => {
    const server: Rec = { ...base, phones: ['+998901112233'], extra: { a: 1 } };
    expect(
      diffConflicts<Rec>({ phones: ['+998900000000'], extra: { a: 2 } }, base, server),
    ).toEqual([]);
    const changed: Rec = { ...base, phones: ['+998907777777'], extra: { a: 3 } };
    expect(
      diffConflicts<Rec>({ phones: ['+998900000000'], extra: { a: 2 } }, base, changed).map(
        (c) => c.field,
      ),
    ).toEqual(['phones', 'extra']);
  });

  it("null va bo'sh qiymatlar", () => {
    expect(diffConflicts<Rec>({ region: null }, base, { ...base, region: null })).toEqual([]);
    expect(diffConflicts<Rec>({ region: 'Buxoro' }, base, { ...base, region: null })).toEqual([
      { field: 'region', mine: 'Buxoro', theirs: null },
    ]);
  });

  it("dirty bo'sh — ziddiyat yo'q", () => {
    expect(diffConflicts<Rec>({}, base, { ...base, name: 'X' })).toEqual([]);
  });
});

describe('isSameValue', () => {
  it.each([
    [1, 1, true],
    [NaN, NaN, true],
    ['a', 'b', false],
    [null, undefined, false],
    [[1, 2], [1, 2], true],
    [[1, 2], [2, 1], false],
    [[1], { 0: 1 }, false],
    [{ a: [1] }, { a: [1] }, true],
    [{ a: 1 }, { a: 1, b: 2 }, false],
    [{ a: 1, b: undefined }, { a: 1, c: undefined }, false],
    [{ a: 1 }, null, false],
  ])('%j ~ %j → %s', (a, b, expected) => {
    expect(isSameValue(a, b)).toBe(expected);
  });
});
