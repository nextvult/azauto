/** Telefon bo'lagiga o'xshash qidiruv: faqat raqam, bo'shliq, `+`, `-`, qavs (kamida bitta raqam). */
const PHONE_LIKE_RE = /^[\d\s+()-]+$/;
const MIN_MEANINGFUL = 2;

/** B-13: kamida 2 ta harf yoki raqam bormi (`%`, `__`, `<b>` kabi faqat belgilar — yo'q). */
export function isMeaningfulSearch(term: string): boolean {
  return (term.match(/[\p{L}\p{N}]/gu) ?? []).length >= MIN_MEANINGFUL;
}

/**
 * B-01: ro'yxatdagi «+998 90 12…» ko'rinishini nusxalab qidirsa ham topilsin — telefonga o'xshash
 * matndan bo'shliq va belgilar olib tashlanadi (`+998 90 12` → `9989012`). Ism/mashina qidiruvi
 * o'zgarmaydi. Ma'nosiz matn (B-13) — `undefined` (filtr qo'llanmaydi, maydonda ishora chiqadi).
 */
export function toApiSearch(term: string): string | undefined {
  const v = term.trim();
  if (!isMeaningfulSearch(v)) return undefined;
  if (PHONE_LIKE_RE.test(v)) return v.replace(/\D/g, '');
  return v;
}
