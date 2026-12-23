import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * 8-modul xodim tomoni (tz/10 8.3.7). `/shop-orders` (`/shop` emas: Vite dev `/shop` → `shop.html` do'konni ochadi) — «Savdo» guruhidagi menyu punkti; faqat do'kon
 * yoqilganda ko'rinadi (`nav.requiresSetting: 'shop.enabled'`, o'chiq bo'lsa backend `404 SHOP_DISABLED`).
 */
export const shopRoutes: RouteObject[] = [
  {
    path: 'shop-orders',
    ...page(() => import('@/features/shop/pages/ShopOrdersPage'), {
      title: 'shop:orders.title',
      permission: 'shop.orders',
      nav: {
        group: 'sales',
        order: 55,
        icon: 'store',
        label: 'nav:shop',
        requiresSetting: 'shop.enabled',
      },
    }),
  },
];

/** `settingsChildren` ga NISBIY yo'l bilan ko'chiriladigan qator (Sozlamalar → «Mobil do'kon»). */
export const shopSettingsRoutes: RouteObject[] = [
  {
    path: 'shop',
    ...page(() => import('@/features/shop/pages/ShopSettingsPage'), {
      title: 'shop:settings.title',
      permission: 'settings.manage',
    }),
  },
];
