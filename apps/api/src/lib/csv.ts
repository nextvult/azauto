/**
 * CSV yordamchisi (7.9.2, 7.9.7): 1-modul tez eksporti va 7-modul fon eksporti bir xil qoida bilan.
 * - Formula in'ektsiyasidan himoya: katak `=`, `@`, tab, CR bilan boshlansa, yoki `+` / `-` dan
 *   keyin raqam/bo'shliq bo'lmasa, boshiga `'` qo'yiladi (`+998…` va manfiy son buzilmaydi).
 * - Fayl: UTF-8 + BOM, `\r\n`, ajratuvchi `,`.
 */

export const CSV_BOM = '﻿';

export function csvCell(v: string): string {
  let s = v;
  if (/^[=@\t\r]/.test(s) || /^[+-](?![\d\s])/.test(s)) s = `'${s}`;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvLine(values: readonly string[]): string {
  return `${values.map(csvCell).join(',')}\r\n`;
}
