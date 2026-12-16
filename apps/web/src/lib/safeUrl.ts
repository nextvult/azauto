/**
 * `<img src>` ga beriladigan tashqi URL (avatar, logotip, rasm) uchun sxema tekshiruvi. Server yoki
 * sozlamadan kelgan qiymat `javascript:`, `vbscript:`, `file:` va h.k. bo'lsa — `null` (chaqiruvchi
 * zaxira ko'rinishni chizadi). Ruxsat: `http:`, `https:`, `blob:`, `data:image/…` va shu saytdagi
 * nisbiy yo'l (`/…`, lekin `//host` emas). Bog'liqliksiz: ochiq forma bundle'ida ham ishlatiladi.
 */
export function safeImageUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const v = url.trim();
  if (!v || v.length > 8192) return null;
  // Boshqaruv belgilari (tab/yangi qator) sxemani yashirish uchun ishlatiladi: `java\tscript:`.
  // eslint-disable-next-line no-control-regex -- boshqaruv belgilari ataylab tekshiriladi
  if (/[\u0000-\u001f\u007f]/.test(v)) return null;
  if (v.startsWith('/')) return v.startsWith('//') || v.includes('\\') ? null : v;
  if (/^data:image\//i.test(v)) return v;
  let parsed: URL;
  try {
    parsed = new URL(v);
  } catch {
    return null;
  }
  return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'blob:'
    ? v
    : null;
}

/**
 * Fayl havolasi / media manbasi (`<a href download>`, `<video|audio src>`, audit X-6): faqat
 * `http(s):`, `blob:` va shu saytdagi nisbiy yo'l. `safeImageUrl` dan farqi — `data:` ham rad etiladi.
 */
export function safeFileUrl(url: unknown): string | null {
  const v = safeImageUrl(url);
  return v && !/^data:/i.test(v) ? v : null;
}

/**
 * Tashqi/foydalanuvchi kiritgan havola (`<a href>`): `http(s):`, `mailto:`, `tel:` va shu saytdagi
 * nisbiy yo'l. `javascript:`, `data:`, `blob:`, `file:` va boshqalar — `null` (matn sifatida chizing).
 */
export function safeLinkUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const v = url.trim();
  if (!v || v.length > 8192) return null;
  // eslint-disable-next-line no-control-regex -- boshqaruv belgilari ataylab tekshiriladi
  if (/[\u0000-\u001f\u007f]/.test(v)) return null;
  if (v.startsWith('/')) return v.startsWith('//') || v.includes('\\') ? null : v;
  let parsed: URL;
  try {
    parsed = new URL(v);
  } catch {
    return null;
  }
  return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol) ? v : null;
}
