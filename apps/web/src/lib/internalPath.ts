/**
 * Ilova ichidagi yo'lmi (ochiq yo'naltirish bo'lmasin): bildirishnoma `data.url`, SW `NAVIGATE` va h.k.
 * Faqat `/` bilan boshlanadigan, `//` va `/\` (brauzer `\` ni `/` deb o'qiydi) bo'lmagan, boshqaruv
 * belgisiz (tab/yangi qator URL'dan olib tashlanadi: `/\t/evil` → `//evil`) yo'l. Oxirida URL tahlili:
 * natija shu saytda qolishi shart.
 */
export function isInternalPath(v: unknown): v is string {
  if (typeof v !== 'string' || !v.startsWith('/') || v.length > 2048) return false;
  if (v.startsWith('//') || v.includes('\\')) return false;
  // eslint-disable-next-line no-control-regex -- boshqaruv belgilari ataylab tekshiriladi
  if (/[\u0000-\u001f\u007f]/.test(v)) return false;
  try {
    const base = 'https://internal.invalid';
    return new URL(v, base).origin === base;
  } catch {
    return false;
  }
}
