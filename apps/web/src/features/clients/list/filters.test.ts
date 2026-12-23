import { describe, expect, it } from 'vitest';
import { isMeaningfulSearch, toApiSearch } from './filters';

describe("B-01 / B-13: qidiruv matni so'rovga", () => {
  it("telefon bo'lagi — bo'shliq va belgilarsiz raqamlar", () => {
    expect(toApiSearch('90 12')).toBe('9012');
    expect(toApiSearch('+998 90 12')).toBe('9989012');
    expect(toApiSearch('(90) 123-45')).toBe('9012345');
    expect(toApiSearch('901')).toBe('901');
  });
  it("ism, mashina, profil qidiruvi o'zgarmaydi", () => {
    expect(toApiSearch('Anvar Karimov')).toBe('Anvar Karimov');
    expect(toApiSearch('Cobalt 2020')).toBe('Cobalt 2020');
    expect(toApiSearch('@ali_99')).toBe('@ali_99');
    expect(toApiSearch('01 A 123 BC')).toBe('01 A 123 BC');
  });
  it('faqat belgidan iborat matn — filtr emas (undefined)', () => {
    expect(toApiSearch('%')).toBeUndefined();
    expect(toApiSearch('__')).toBeUndefined();
    expect(toApiSearch('<b>')).toBeUndefined();
    expect(toApiSearch('+ -')).toBeUndefined();
    expect(isMeaningfulSearch('<>')).toBe(false);
    expect(isMeaningfulSearch('ab')).toBe(true);
  });
});
