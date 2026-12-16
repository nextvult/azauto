import { describe, expect, it } from 'vitest';
import { isInternalPath } from './internalPath';

describe('isInternalPath (ochiq yo‘naltirish yo‘q)', () => {
  it.each(['/', '/clients/1?open=chat', '/inbox/c1#m', '/settings/audit?x=//y'])(
    '%s — ichki',
    (v) => expect(isInternalPath(v)).toBe(true),
  );

  it.each([
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/\t/evil.example',
    '/\n/evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    'clients/1',
    '',
    null,
    42,
    `/${'a'.repeat(3000)}`,
  ])('%j — tashqi yoki yaroqsiz', (v) => expect(isInternalPath(v)).toBe(false));
});
