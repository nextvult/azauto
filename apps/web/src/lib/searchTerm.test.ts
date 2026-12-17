import { describe, expect, it } from 'vitest';
import { isMeaningfulSearch, toApiSearch } from './searchTerm';

describe('searchTerm', () => {
  it('telefon bo`lagi raqamga keltiriladi', () => {
    expect(toApiSearch('+998 90 565')).toBe('99890565');
    expect(toApiSearch('90 565 77')).toBe('9056577');
    expect(toApiSearch('(90)-565')).toBe('90565');
  });
  it('ism o`zgarmaydi, ma`nosiz matn — undefined', () => {
    expect(toApiSearch('  Ali ')).toBe('Ali');
    expect(toApiSearch('%')).toBeUndefined();
    expect(isMeaningfulSearch('a')).toBe(false);
  });
});
