import { describe, expect, it } from 'vitest';
import { makeStage } from '@/test';
import {
  fromStages,
  isDirty,
  moveRow,
  newRow,
  stageDisplayName,
  toBody,
  updateRow,
  usedRoles,
  validateRows,
} from './stageDraft';

const stages = [
  makeStage({ position: 2, nameUz: 'B', nameRu: null, role: 'VEHICLE' }),
  makeStage({ position: 1, nameUz: 'A', role: 'NEW', nameRu: 'А' }),
];

describe('stageDraft', () => {
  it("position bo'yicha tartiblaydi; nameRu null → ''", () => {
    const rows = fromStages(stages);
    expect(rows.map((r) => r.nameUz)).toEqual(['A', 'B']);
    expect(rows[1]!.nameRu).toBe('');
  });

  it('moveRow chegaradan chiqmaydi', () => {
    const rows = fromStages(stages);
    expect(moveRow(rows, 0, -1).map((r) => r.nameUz)).toEqual(['A', 'B']);
    expect(moveRow(rows, 0, 1).map((r) => r.nameUz)).toEqual(['B', 'A']);
  });

  it("isDirty: o'zgarishsiz false, tartib/nom bilan true, bo'sh joylar hisobga olinmaydi", () => {
    const rows = fromStages(stages);
    expect(isDirty(rows, stages)).toBe(false);
    expect(isDirty(moveRow(rows, 0, 1), stages)).toBe(true);
    expect(isDirty(updateRow(rows, rows[0]!.key, { nameUz: ' A ' }), stages)).toBe(false);
    expect(isDirty([...rows, newRow('X')], stages)).toBe(true);
  });

  it("usedRoles: o'zi hisobga olinmaydi", () => {
    const rows = fromStages(stages);
    expect([...usedRoles(rows, rows[0]!.key)]).toEqual(['VEHICLE']);
  });

  it("validateRows: bo'sh va juda uzun nom", () => {
    const rows = updateRow(fromStages(stages), fromStages(stages)[0]!.key, { nameUz: '  ' });
    expect(validateRows(rows).get(rows[0]!.key)).toEqual({ nameUz: 'required' });
    const long = updateRow(rows, rows[1]!.key, { nameUz: 'x'.repeat(51) });
    expect(validateRows(long).get(rows[1]!.key)).toEqual({ nameUz: 'tooLong' });
  });

  it("toBody: shared sxema bo'yicha, yangi qatorda id yo'q", () => {
    const rows = [...fromStages(stages), newRow(' Yangi ')];
    const body = toBody(rows);
    expect(body.stages[2]).toEqual({ nameUz: 'Yangi', nameRu: null, color: '#888888', role: null });
    expect(body.stages[0]!.id).toBe(rows[0]!.id);
  });
});

describe('stageDisplayName', () => {
  it("joriy tilda; ruscha bo'sh bo'lsa o'zbekcha", () => {
    expect(stageDisplayName({ nameUz: "Yangi so'rov", nameRu: 'Новый' }, 'ru')).toBe('Новый');
    expect(stageDisplayName({ nameUz: "Yangi so'rov", nameRu: 'Новый' }, 'uz')).toBe(
      "Yangi so'rov",
    );
    expect(stageDisplayName({ nameUz: 'Qiziqmoqda', nameRu: null }, 'ru')).toBe('Qiziqmoqda');
  });
});
