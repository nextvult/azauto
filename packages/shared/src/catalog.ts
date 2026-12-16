/**
 * Kod normallashtirish (8.9.3, S.3.9). 4-modul `Product.catalogNormalized` va 8-modul kross-katalog
 * **bir xil** funksiyani ishlatadi: aks holda qidiruv mos kelmaydi.
 *
 * Qadamlar: `NFKC` → katta harf → kirill o'xshash harflar lotinga → `[A-Z0-9]` dan boshqa hamma
 * belgi (bo'shliq, tire, nuqta, `/`) olib tashlanadi. `d-1660`, `D 1660`, `Д1660` → `D1660`.
 */
const CYR_LOOKALIKE: Record<string, string> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  Х: 'X',
  Д: 'D',
};

export function normalizeCode(s: string | null | undefined): string {
  if (!s) return '';
  let out = '';
  for (const ch of s.normalize('NFKC').toUpperCase()) out += CYR_LOOKALIKE[ch] ?? ch;
  return out.replace(/[^A-Z0-9]/g, '');
}

/** Normallashtirilgan qiymatdagi faqat raqamlar. */
export function codeDigits(s: string): string {
  return normalizeCode(s).replace(/\D/g, '');
}
