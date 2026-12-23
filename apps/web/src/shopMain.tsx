import './zodSetup'; // birinchi: zod `jitless` (CSP ostida eval sinovi yo'q)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initReactI18next } from 'react-i18next';
import ruCommon from '@/i18n/ru/common.json';
import ruShopfront from '@/i18n/ru/shopfront.json';
import uzCommon from '@/i18n/uz/common.json';
import uzShopfront from '@/i18n/uz/shopfront.json';
import { ShopApp } from '@/features/shop/storefront/ShopApp';
import { detectShopLocale } from '@/features/shop/storefront/locale';
import { setPublicLocaleSource } from '@/api/publicClient';

/**
 * Mijozlar do'koni kirish nuqtasi (`/shop-app/*`, tz/10 8.3, F.14.1): alohida yengil bundle.
 * Ataylab YO'Q: CRM `boot()`, Shell, xodim auth'i, socket, `react-router` va `@/i18n`.
 * Til — brauzer tili (uz/ru); matnlar bundle ichida: `common` va `shopfront`.
 */
const lng = detectShopLocale(
  navigator.languages.length ? navigator.languages : [navigator.language],
);

await i18next.use(initReactI18next).init({
  lng,
  fallbackLng: 'uz',
  supportedLngs: ['uz', 'ru'],
  ns: ['common', 'shopfront'],
  defaultNS: 'common',
  resources: {
    uz: { common: uzCommon, shopfront: uzShopfront },
    ru: { common: ruCommon, shopfront: ruShopfront },
  },
  interpolation: { escapeValue: false },
  returnNull: false,
  react: { useSuspense: false },
});
document.documentElement.lang = lng;
setPublicLocaleSource(() => lng);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});

const container = document.getElementById('root');
if (!container) throw new Error('#root topilmadi');

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ShopApp />
    </QueryClientProvider>
  </StrictMode>,
);
