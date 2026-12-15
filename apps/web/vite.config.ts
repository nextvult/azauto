import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type ConfigEnv, type Plugin, type UserConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

/** Og'ir kutubxonalar alohida bo'lakka (F.14.1): kesh uzoq yashaydi, ilova kodi alohida yangilanadi. */
function manualChunks(id: string): string | undefined {
  if (!id.includes('node_modules')) return undefined;
  if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/.test(id))
    return 'react';
  if (id.includes('@tanstack')) return 'tanstack';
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

export default defineConfig(({ mode }: ConfigEnv): UserConfig => ({
  plugins: [
    react(),
    appName(loadEnv(mode, import.meta.dirname, 'VITE_').VITE_APP_NAME || 'CRM'),
    // PWA (F.13): vite-plugin-pwa o'rnatilgan, lekin service worker (`src/pwa/sw.ts`,
    // `injectManifest`) F6 bosqichida yoziladi. Hozir ulanmaydi, build buzilmasin.
    // VitePWA({ strategies: 'injectManifest', srcDir: 'src/pwa', filename: 'sw.ts', registerType: 'prompt', ... })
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
    sourcemap: true,
    rolldownOptions: {
      output: { manualChunks },
    },
  },
}));
