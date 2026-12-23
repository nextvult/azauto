// Content-Security-Policy `<meta>` (production yig'ilma). `vite.config.ts` import qiladi (Node muhitida),
// shuning uchun bu faylda DOM va `@/` importi yo'q; xesh funksiyasi tashqaridan beriladi.
//
// Nega meta: CSP — XSS bo'lsa ham begona skript ishlamasligi uchun ikkinchi qavat. Asosiysi veb-server
// sarlavhasi (README «Xavfsizlik sarlavhalari»); meta esa server sozlanmagan bo'lsa ham ishlaydi.
// Meta'da `frame-ancestors`, `report-uri`, `sandbox` ishlamaydi — ular faqat sarlavhada.
// Dev'da qo'yilmaydi: Vite HMR inline skript va `eval` ishlatadi.

export type CspPage = 'app' | 'form';

/** HTML dagi `src` siz `<script>` lar matni (aynan teglar orasidagi matn — xesh shundan olinadi). */
export function inlineScriptBodies(html: string): string[] {
  const out: string[] = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const attrs = m[1] ?? '';
    const body = m[2] ?? '';
    if (/\bsrc\s*=/i.test(attrs) || !body.trim()) continue;
    out.push(body);
  }
  return out;
}

/**
 * Siyosat matni. `scriptHashes` — inline skriptlarning base64 SHA-256 xeshlari (`'sha256-…'` siz).
 * - `img-src https:` — kanal avatarlari va kompaniya logotipi tashqi manzilda bo'lishi mumkin;
 *   `blob:`/`data:` — yuklashdan oldingi ko'rinish.
 * - `media-src https:` — fayl S3'da bo'lsa API imzolangan tashqi havolaga yo'naltiradi (2.11.4).
 * - `connect-src 'self'` — API va Socket.IO bir saytda (F.4.9); CSP3 da `'self'` shu hostdagi `ws(s):` ni ham oladi.
 * - `style-src 'self'` (audit X-5, `'unsafe-inline'` OLIB TASHLANDI): React `style={{}}` CSSOM orqali
 *   qo'yadi (CSP uni to'smaydi), ilovada `<style>` qo'shadigan kutubxona va `style="…"` li HTML satri yo'q.
 *   Production yig'ilmada 23 sahifa brauzerda ochilib tekshirildi — style-src buzilishi 0. Yangi kutubxona
 *   `<style>` qo'shsa — `securitypolicyviolation` konsolda ko'rinadi, uni CSS faylga ko'chiring.
 */
export function buildCsp(page: CspPage, scriptHashes: readonly string[]): string {
  const script = ["'self'", ...scriptHashes.map((h) => `'sha256-${h}'`)].join(' ');
  const directives: Array<[string, string]> = [
    ['default-src', "'self'"],
    ['script-src', script],
    ['style-src', "'self'"],
    ['img-src', "'self' data: blob: https:"],
    ['media-src', page === 'app' ? "'self' data: blob: https:" : "'none'"],
    ['font-src', "'self' data:"],
    ['connect-src', "'self'"],
    ['worker-src', page === 'app' ? "'self'" : "'none'"],
    ['manifest-src', "'self'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
  ];
  return directives.map(([k, v]) => `${k} ${v}`).join('; ');
}

/** `<meta http-equiv="Content-Security-Policy">` ni `<head>` boshiga (`charset` dan keyin) qo'yadi. */
export function injectCspMeta(html: string, csp: string): string {
  if (/http-equiv=["']?Content-Security-Policy/i.test(html)) return html;
  const tag = `<meta http-equiv="Content-Security-Policy" content="${csp.replaceAll('"', '&quot;')}" />`;
  const charset = /<meta\s+charset=[^>]*>/i.exec(html);
  if (charset) {
    const end = charset.index + charset[0].length;
    return `${html.slice(0, end)}\n    ${tag}${html.slice(end)}`;
  }
  return html.replace(/<head[^>]*>/i, (h) => `${h}\n    ${tag}`);
}

/** Butun jarayon: inline skriptlar xeshlanadi, siyosat meta sifatida qo'yiladi. */
export function applyCsp(
  html: string,
  page: CspPage,
  sha256Base64: (text: string) => string,
): string {
  const hashes = inlineScriptBodies(html).map(sha256Base64);
  return injectCspMeta(html, buildCsp(page, hashes));
}
