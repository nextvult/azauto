// 409 versiya ziddiyatida maydonlarni solishtirish (F.11.5). Sof funksiya: holat ham, tarmoq ham yo'q.

export type FieldConflict<T extends object> = { field: keyof T; mine: unknown; theirs: unknown };

/** Tuzilma bo'yicha tenglik: maydon qiymati massiv yoki obyekt bo'lishi mumkin (telefonlar, qo'shimcha maydonlar). */
export function isSameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => isSameValue(v, b[i]));
  }
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const ka = Object.keys(ra);
  if (ka.length !== Object.keys(rb).length) return false;
  return ka.every((k) => Object.hasOwn(rb, k) && isSameValue(ra[k], rb[k]));
}

/**
 * Uch tomonlama solishtirish (F.11.5.3–4). Ziddiyat faqat shunda:
 * serverdagi qiymat tahrir boshlangandagidan (`base`) o'zgargan **va** biznikidan farq qiladi.
 * Boshqa xodim boshqa maydonni o'zgartirgan bo'lsa — ziddiyat yo'q (avtomatik birlashtiriladi);
 * ikkalamiz bir xil qiymat yozgan bo'lsak ham ziddiyat yo'q.
 */
export function diffConflicts<T extends object>(
  dirty: Partial<T>,
  base: T,
  server: T,
): Array<FieldConflict<T>> {
  const out: Array<FieldConflict<T>> = [];
  for (const field of Object.keys(dirty) as Array<keyof T>) {
    const mine = dirty[field];
    const theirs = server[field];
    if (isSameValue(theirs, base[field]) || isSameValue(theirs, mine)) continue;
    out.push({ field, mine, theirs });
  }
  return out;
}
