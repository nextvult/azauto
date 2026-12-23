import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import {
  defineConfig,
  loadEnv,
  type ConfigEnv,
  type Connect,
  type Plugin,
  type PluginOption,
  type UserConfig,
} from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { applyCsp } from './src/pwa/csp.ts';
import { buildManifest, readTokenColor } from './src/pwa/manifest.ts';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

/** Og'ir kutubxonalar alohida bo'lakka (F.14.1): kesh uzoq yashaydi, ilova kodi alohida yangilanadi. */
function manualChunks(id: string): string | undefined {
  // F.16.9: `@azauto/shared` ning zod'siz qismi (rollar, segmentlar, tillar, ruxsatlar) boshlang'ich
  // yuklanishda kerak; zod sxemalari esa faqat formalar bilan (lazy). Alohida bo'lak bo'lmasa, rolldown
  // ularni sxemalar bilan bir bo'lakka qo'yadi va `SEGMENTS` uchun zod (~25 KB gzip) boshlang'ich
  // yuklanishga tushadi. Bu fayllar zod'ni import qilmaydi (bog'liqliklari bo'lakka tortilmaydi).
  if (/[\\/]packages[\\/]shared[\\/]src[\\/](roles|permissions)\.ts$/.test(id))
    return 'shared-core';
  // Ochiq forma ishlatadigan yengil `@/ui` o'ramlari bitta bo'lakda (har komponent alohida mayda fayl
  // bo'lib ketmasin — har so'rov qimmat). Qolgani (Menu, Dialog, Table, toast…) faqat ilovaga kerak:
  // `treeshake` dagi yon ta'sirsizlik tufayli forma ularni yuklamaydi (F.14.1).
  if (/[\\/]src[\\/]ui[\\/](Spinner|Button|inputs|Field|icons|Banner|misc)\.tsx$/.test(id))
    return 'ui-core';
  if (!id.includes('node_modules')) return undefined;
  // `react-router` alohida: ochiq forma (F.14.1) react'ni oladi, router'ni emas.
  if (/[\\/]node_modules[\\/]react-router[\\/]/.test(id)) return 'router';
  if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
  if (id.includes('@tanstack')) return 'tanstack';
  // `<Trans>` (va uning HTML tahlilchisi) alohida: ilova sahifalari ishlatadi, ochiq forma esa faqat
  // `useTranslation` ni — umumiy `i18n` bo'lagiga tushsa forma byudjeti (100 KB) oshadi.
  if (/react-i18next[\\/]dist[\\/]es[\\/]Trans|html-parse-stringify/.test(id)) return 'i18n-trans';
  if (/i18next/.test(id)) return 'i18n';
  if (/socket\.io|engine\.io/.test(id)) return 'socket';
  return undefined;
}

/** `index.html` dagi `%APP_NAME%` — mijoz nomi build vaqtida `.env` dan (F.16.6). */
function appName(name: string): Plugin {
  return {
    name: 'azauto-app-name',
    transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', name),
  };
}

/**
 * F.14.1: ochiq forma (`/f/:slug`) alohida kirish (`form.html`). Dev'da Vite SPA zaxirasi `index.html`
 * beradi, shuning uchun `/f/*` navigatsiyasi shu yerda `form.html` ga yo'naltiriladi. Productionda
 * buni veb-server qiladi (README: nginx `location ^~ /f/`).
 */
function publicFormEntry(): Plugin {
  const rewrite: Connect.NextHandleFunction = (req, _res, next) => {
    if (req.method === 'GET' && /^\/f\/[^/?#]+\/?(\?|#|$)/.test(req.url ?? ''))
      req.url = '/form.html';
    // Mijozlar do'koni (tz/10 8.3): `/shop-app` va ichidagi har yo'l — `shop.html` (o'z marshrutlovchisi).
    // Nuqtali so'nggi bo'lak (fayl) emas — nginx: `location ^~ /shop-app { try_files … /shop.html; }`.
    else if (req.method === 'GET' && /^\/shop-app(\/[^.?#]*)?(\?|#|$)/.test(req.url ?? ''))
      req.url = '/shop.html';
    next();
  };
  return {
    name: 'azauto-public-form-entry',
    configureServer: (server) => void server.middlewares.use(rewrite),
    configurePreviewServer: (server) => void server.middlewares.use(rewrite),
  };
}

/**
 * Xavfsizlik: production HTML ga CSP `<meta>` (`src/pwa/csp.ts`). Inline tema skripti xesh bilan
 * ruxsat etiladi. Faqat build'da — dev'da Vite HMR inline skript ishlatadi.
 */
function cspMeta(): Plugin {
  const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('base64');
  return {
    name: 'azauto-csp-meta',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) =>
        // Do'kon (`shop.html`) ochiq forma siyosatida: service worker va media yo'q.
        applyCsp(html, /(form|shop)\.html$/.test(ctx.filename) ? 'form' : 'app', sha256),
    },
  };
}

/** F.13.1–F.13.2: manifest (nom va ikonkalar `.env` dan, ranglar tokenlardan) va service worker. */
function pwa(mode: string): PluginOption {
  const env = loadEnv(mode, import.meta.dirname, 'VITE_');
  const tokens = readFileSync(new URL('./src/ui/tokens.css', import.meta.url), 'utf8');
  const bg = readTokenColor(tokens, '--color-bg', '#edf0f5');
  return VitePWA({
    strategies: 'injectManifest',
    srcDir: 'src/pwa',
    filename: 'sw.ts',
    registerType: 'prompt',
    injectRegister: false,
    manifest: buildManifest(
      { appName: env.VITE_APP_NAME, iconsDir: env.VITE_PWA_ICONS_DIR },
      { theme: bg, background: bg },
    ),
    injectManifest: {
      // Statik fayllar: JS, CSS, shrift, ikonka, ovoz, oflayn sahifa (F.13.2). Source map yo'q.
      globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico,wav,webmanifest}'],
      rollupFormat: 'iife',
    },
    devOptions: { enabled: false },
  });
}

export default defineConfig(({ mode }: ConfigEnv): UserConfig => ({
  plugins: [
    react(),
    publicFormEntry(),
    appName(loadEnv(mode, import.meta.dirname, 'VITE_').VITE_APP_NAME || 'CRM'),
    cspMeta(),
    // PWA (F.13): service worker `src/pwa/sw.ts` (`injectManifest`), manifest `.env` dan (F.16.6).
    // Ro'yxatdan o'tkazishni ilova o'zi qiladi (`src/pwa/update.ts`), shuning uchun `injectRegister: false`.
    // Testda (vitest) ulanmaydi.
    ...(mode === 'test' ? [] : [pwa(mode)]),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  define: {
    // F.13.4: frontend versiyasi `X-Client-Version` va yangi versiya tekshiruvi uchun.
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version),
  },
  server: {
    port: 5173,
    // F.4.9: web va API bir saytda — dev'da proxy orqali (refresh cookie SameSite=Strict).
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
      '/socket.io': { target: 'http://localhost:3000', ws: true, changeOrigin: false },
    },
  },
  build: {
    target: 'es2022',
    // `hidden`: map fayllar yig'iladi (xato tahlili uchun), lekin JS da `sourceMappingURL` yo'q —
    // brauzer ularni so'ramaydi. Serverga chiqarilmaydi (README «Xavfsizlik sarlavhalari»: `*.map` → 404).
    sourcemap: 'hidden',
    rolldownOptions: {
      // Ikki kirish (F.14.1): asosiy ilova va ochiq forma (`/f/:slug`) alohida yengil bundle.
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        form: fileURLToPath(new URL('./form.html', import.meta.url)),
        shop: fileURLToPath(new URL('./shop.html', import.meta.url)),
      },
      output: { manualChunks },
      // F.16.9: `@azauto/shared` (barrel, `package.json` da `sideEffects` yo'q) yon ta'sirsiz —
      // `SEGMENTS`/`LOCALES` kabi import butun barrelni (zod sxemalari, ~30 KB gzip) boshlang'ich
      // yuklanishga tortmasin: faqat kerakli modul olinadi.
      treeshake: {
        moduleSideEffects: [
          { test: /[\\/]packages[\\/]shared[\\/]src[\\/]/, sideEffects: false },
          // `@/ui` barrel'i (CSS'ni import qiladigan `index.ts` dan tashqari) yon ta'sirsiz: ochiq forma
          // faqat ishlatgan o'ramlarini oladi, Menu/Dialog/Table/toast/hotkeys esa ilova bo'lagida qoladi.
          {
            test: /[\\/]src[\\/](ui[\\/](?!index\.)[^\\/]+|lib[\\/]hotkeys)\.tsx?$/,
            sideEffects: false,
          },
        ],
      },
    },
  },
}));
