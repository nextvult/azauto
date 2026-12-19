/**
 * CSV yordamchisi (7.9.2, 7.9.7): 1-modul tez eksporti va 7-modul fon eksporti bir xil qoida bilan.
 * - Formula in'ektsiyasidan himoya: katak `=`, `@`, tab, CR bilan boshlansa, yoki `+` / `-` bilan
 *   boshlanib, to'liq son/telefon bo'lmasa (`-1+cmd|…`, `+1+HYPERLINK(…)`), boshiga `'` qo'yiladi.
 *   `+998 90 123-45-67`, `-12.50` kabi faqat raqam va belgilardan iborat qiymat buzilmaydi.
 * - Fayl: UTF-8 + BOM, `\r\n`, ajratuvchi `,`.
 */

export const CSV_BOM = '﻿';

/** Ishora bilan boshlangan, lekin faqat raqam, bo'shliq, `().,;+-` dan iborat (funksiya chaqiruvi bo'lmaydi) qiymat — formula emas. */
const SAFE_SIGNED = /^[+-][\d\s().,;+-]*\d[\d\s().,;+-]*$/;

export function csvCell(v: string): string {
  let s = v;
  if (/^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !SAFE_SIGNED.test(s))) s = `'${s}`;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvLine(values: readonly string[]): string {
  return `${values.map(csvCell).join(',')}\r\n`;
}
