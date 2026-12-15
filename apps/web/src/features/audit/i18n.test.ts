import { describe, expect, it } from 'vitest';
import ru from '@/i18n/ru/audit.json';
import uz from '@/i18n/uz/audit.json';
import { KNOWN_ACTIONS, KNOWN_ENTITY_TYPES } from './types';

function lookup(tree: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
      tree,
    );
}

describe('audit tarjimalari', () => {
  it.each([
    ['uz', uz],
    ['ru', ru],
  ])('%s: backenddagi HAMMA harakat va obyekt kodlari tarjima qilingan', (_l, tree) => {
    for (const code of KNOWN_ACTIONS) {
      expect(typeof lookup(tree, `actions.${code}`), code).toBe('string');
    }
    for (const type of KNOWN_ENTITY_TYPES) {
      expect(typeof lookup(tree, `entities.${type}`), type).toBe('string');
    }
  });
});
