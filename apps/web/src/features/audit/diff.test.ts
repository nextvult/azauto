import { describe, expect, it } from 'vitest';
import { describeChange, formatValue } from './diff';

describe('audit diff (E-04)', () => {
  it("oddiy qiymatlar ro'yxati: qo'shilgan va o'chirilganlar", () => {
    expect(describeChange(['A', 'B'], ['B', 'C'], 'uz')).toEqual([
      { kind: 'removed', label: 'A' },
      { kind: 'added', label: 'C' },
    ]);
  });

  it("kodli elementlar: o'zgargan maydon, ruscha nom ru tilida", () => {
    const before = [{ code: 'PRICE', nameUz: 'Narx', nameRu: 'Цена', requiresComment: false }];
    const after = [{ code: 'PRICE', nameUz: 'Narx', nameRu: 'Цена', requiresComment: true }];
    expect(describeChange(before, after, 'ru')).toEqual([
      { kind: 'changed', label: 'Цена', field: 'requiresComment', before: false, after: true },
    ]);
  });

  it("tartib o'zgarishi bitta qator; position har elementda takrorlanmaydi", () => {
    const a = { id: '1', nameUz: 'A', position: 0 };
    const b = { id: '2', nameUz: 'B', position: 1 };
    expect(
      describeChange(
        [a, b],
        [
          { ...b, position: 0 },
          { ...a, position: 1 },
        ],
        'uz',
      ),
    ).toEqual([{ kind: 'reordered', label: 'B → A' }]);
  });

  it('obyekt: ichki maydonlar; tushunilmagan shakl — null', () => {
    expect(
      describeChange({ start: '09:00', end: '20:00' }, { start: '09:00', end: '21:00' }, 'uz'),
    ).toEqual([{ kind: 'changed', label: 'end', field: '', before: '20:00', after: '21:00' }]);
    expect(describeChange([{ x: 1 }], [{ x: 2 }], 'uz')).toBeNull();
    expect(describeChange('a', 'b', 'uz')).toBeNull();
  });

  it('formatValue', () => {
    expect(formatValue(null)).toBe('—');
    expect(formatValue(['a', 'b'])).toBe('a, b');
    expect(formatValue(5)).toBe('5');
  });
});
