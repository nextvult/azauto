/**
 * Bitta katak (backend `csvCell` bilan bir xil). Formula in'eksiyasidan himoya: `=`, `@`, tab, CR
 * yoki `+`/`-` (son emas) bilan boshlansa oldiga `'` qo'yiladi — Excel uni formula deb ishlatmaydi
 * (manfiy son `-12.50` o'zgarmaydi). Qo'shtirnoq, vergul, nuqtali vergul, yangi qator — qo'shtirnoqda.
 */
export function csvCell(v: string): string {
  let s = v;
  if (/^[=@\t\r]/.test(s) || /^[+-](?![\d\s])/.test(s)) s = `'${s}`;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * CSV: ajratuvchi `;` — o'zbek/rus Excel ro'yxat ajratuvchisi (Tovarlar eksporti bilan bir xil);
 * vergul bilan bo'lsa fayl bitta ustunda ochiladi.
 */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}

export function downloadCsv(filename: string, rows: readonly (readonly string[])[]): void {
  if (typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob(['﻿', toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
