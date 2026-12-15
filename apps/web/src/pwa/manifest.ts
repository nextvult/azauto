// PWA manifesti (F.13.1, F.16.6): build vaqtida `.env` dan yig'iladi — kompaniya nomi kodda yo'q.
// `vite.config.ts` import qiladi (Node muhitida), shuning uchun bu faylda DOM va `@/` importi yo'q.

export type ManifestEnv = {
  /** `VITE_APP_NAME` (mijoz nomi). */
  appName?: string | undefined;
  /** `VITE_PWA_ICONS_DIR` — `public/` ichidagi ikonkalar papkasi (standart `icons`). */
  iconsDir?: string | undefined;
};

export type ManifestIcon = { src: string; sizes: string; type: string; purpose?: string };

export type AppManifest = {
  name: string;
  short_name: string;
  lang: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  theme_color: string;
  background_color: string;
  icons: ManifestIcon[];
  shortcuts: Array<{ name: string; url: string }>;
};

const DEFAULT_NAME = 'CRM';
const DEFAULT_ICONS_DIR = 'icons';

/**
 * `tokens.css` dan rang (dark tema — standart, F.12.2). Topilmasa `fallback`.
 * Faqat `--nom: #hex;` ko'rinishi (manifest boshqa formatni qabul qilmasligi mumkin).
 */
export function readTokenColor(css: string, name: string, fallback: string): string {
  const darkBlock = /\[data-theme=['"]?dark['"]?\][^{]*\{([^}]*)\}/.exec(css)?.[1] ?? css;
  const re = new RegExp(`${name.replace(/[-]/g, '\\-')}\\s*:\\s*(#[0-9a-fA-F]{3,8})\\s*;`);
  return re.exec(darkBlock)?.[1] ?? re.exec(css)?.[1] ?? fallback;
}

/**
 * F.13.1: `display: standalone`, `start_url`/`scope` `/`, ranglar tokenlardan, ikonkalar 192/512 va
 * `maskable`. Yorliqlar: «Savdo» (`/deals`); «Suhbatlar» (`/inbox`) 2-modul ulanganda qo'shiladi.
 * Yorliq nomlari i18n'dan olinmaydi (manifest statik), shuning uchun o'zbekcha (standart til).
 */
export function buildManifest(
  env: ManifestEnv,
  colors: { theme: string; background: string },
): AppManifest {
  const name = env.appName?.trim() || DEFAULT_NAME;
  const dir = (env.iconsDir?.trim() || DEFAULT_ICONS_DIR).replace(/^\/+|\/+$/g, '');
  return {
    name,
    short_name: name,
    // Standart til (F.12.1); manifest statik, tilga qarab o'zgarmaydi.
    lang: 'uz',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: colors.theme,
    background_color: colors.background,
    icons: [
      { src: `/${dir}/icon-192.png`, sizes: '192x192', type: 'image/png' },
      { src: `/${dir}/icon-512.png`, sizes: '512x512', type: 'image/png' },
      { src: `/${dir}/maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [{ name: 'Savdo', url: '/deals' }],
  };
}
