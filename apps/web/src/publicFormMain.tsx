import './zodSetup'; // birinchi: zod `jitless` (CSP ostida eval sinovi yo'q)
import i18next from 'i18next';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initReactI18next } from 'react-i18next';
import ruCommon from '@/i18n/ru/common.json';
import ruPublicForm from '@/i18n/ru/publicForm.json';
import uzCommon from '@/i18n/uz/common.json';
import uzPublicForm from '@/i18n/uz/publicForm.json';
import { PublicForm } from '@/features/publicForm/PublicForm';
import { detectFormLocale } from '@/features/publicForm/model';
import { setPublicLocaleSource } from '@/api/publicClient';

/**
 * Ochiq forma kirish nuqtasi (`/f/:slug`, F.8.4, F.14.1): alohida yengil bundle. Ataylab YO'Q:
 * `boot()`, providerlar, router, TanStack Query, socket, auth va `@/i18n` (u brauzer xotirasini va
 * `zod`ni tortadi). Til — brauzer tili (uz/ru), xodim tanlovi emas; matnlar bundle ichida (qo'shimcha
 * so'rovsiz): `common` (Spinner, ErrorState, Banner) va `publicForm`.
 */
const lng = detectFormLocale(
  navigator.languages.length ? navigator.languages : [navigator.language],
);

await i18next.use(initReactI18next).init({
  lng,
  fallbackLng: 'uz',
  supportedLngs: ['uz', 'ru'],
  ns: ['common', 'publicForm'],
  defaultNS: 'common',
  resources: {
    uz: { common: uzCommon, publicForm: uzPublicForm },
    ru: { common: ruCommon, publicForm: ruPublicForm },
  },
  interpolation: { escapeValue: false }, // React o'zi ekranlaydi
  returnNull: false,
  react: { useSuspense: false },
});
document.documentElement.lang = lng;
setPublicLocaleSource(() => lng); // Accept-Language: forma tili

/** `/f/<slug>` (oxirida `/` bo'lishi mumkin); boshqa shakl — `undefined` («Forma topilmadi»). */
function slugFromPath(pathname: string): string | undefined {
  const m = /^\/f\/([^/]+)\/?$/.exec(pathname);
  if (!m?.[1]) return undefined;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return undefined;
  }
}

const container = document.getElementById('root');
if (!container) throw new Error('#root topilmadi');
const slug = slugFromPath(window.location.pathname);

createRoot(container).render(
  <StrictMode>
    <PublicForm slug={slug} locale={lng} />
  </StrictMode>,
);
