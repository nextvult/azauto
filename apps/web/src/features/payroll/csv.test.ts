import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv';

describe('payroll CSV', () => {
  it("formula bilan boshlanadigan katak oldiga ' qo'yiladi", () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('+cmd')).toBe("'+cmd");
    expect(csvCell('-cmd')).toBe("'-cmd");
    expect(csvCell('\tx')).toBe("'\tx");
    expect(csvCell('\rx')).toBe(`"'\rx"`);
  });

  it("sonlar va oddiy matn o'zgarmaydi; maxsus belgilar qo'shtirnoqda", () => {
    expect(csvCell('-12.50')).toBe('-12.50');
    expect(csvCell('+998 90')).toBe('+998 90');
    expect(csvCell('Ali')).toBe('Ali');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(
      toCsv([
        ['a', '=1'],
        ['2', '3'],
      ]),
    ).toBe("a,'=1\r\n2,3");
  });
});
