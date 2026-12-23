import { describe, expect, it } from 'vitest';
import ru from '@/i18n/ru/pipeline.json';
import uz from '@/i18n/uz/pipeline.json';
import { STAGE_ROLES } from '@azauto/shared';

function keys(tree: unknown, prefix = ''): string[] {
  if (!tree || typeof tree !== 'object') return [prefix];
  return Object.entries(tree).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('pipeline tarjimalari', () => {
  it('uz va ru kalitlari teng', () => {
    expect(keys(ru).sort()).toEqual(keys(uz).sort());
  });
  it('hamma bosqich vazifasi (STAGE_ROLES) tarjima qilingan', () => {
    for (const tree of [uz, ru]) {
      for (const r of STAGE_ROLES)
        expect(typeof (tree.role as Record<string, string>)[r]).toBe('string');
    }
  });
});
