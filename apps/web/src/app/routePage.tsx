import type { Permission, Segment } from '@azauto/shared';
import type { QueryClient } from '@tanstack/react-query';
import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { ChunkLoadError } from '@/app/chunkLoadError';
import { RouteErrorBoundary } from '@/app/pages/RouteErrorBoundary';
import { loadNamespaces } from '@/i18n';

// Marshrut qatorining «qurilish bloklari» (`page()`, `RouteHandle`). `router.tsx` dan alohida:
// feature `routes.tsx` lari (va ularning testlari) shu yerdan oladi, `router.tsx` esa feature
// sahifalarini faqat lazy `import()` bilan yuklaydi — aylanma import (TDZ) yo'q.

export type NavGroup = 'main' | 'sales' | 'manage';

export type RouteHandle = {
  /**
   * Sahifa nomi — i18n kaliti (`nav:deals`). TopBar'dagi `<h1>` (sahifaning YAGONA sarlavhasi) va
   * breadcrumb shundan; sahifalar o'zi takroriy sarlavha chizmaydi (ichki bo'limlar — `<h2>`).
   */
  title?: string;
  /** Hammasi kerak (AND, 0.3.3). */
  permission?: Permission | Permission[];
  /** Kamida bittasi kerak (OR). `permission` bilan birga bo'lsa ikkalasi ham bajarilishi shart. */
  anyOf?: Permission[];
  /** Faqat shu segment(lar)da ochiladi (masalan Pochta hisoblash — faqat Dona). */
  segments?: Segment[];
  /**
   * Menyu punkti (manba 3.1). `order` — manba 3.1 jadvalidagi № × 10 (`router.tsx` dagi ro'yxat).
   * `personal` — admin bo'lmaganlar uchun «Shaxsiy» guruhidagi punkt (Mening oyligim, F.12.6).
   * `badgeKey` — sanoq kaliti (F.8.2, 3.19 `GET /badges`: `tasksOverdue`, …). Qiymatni
   * `app/navBadges.ts` beradi (feature kodi app'ga statik kirmaydi); 0 yoki yo'q — belgi yo'q.
   */
  nav?: {
    group: NavGroup;
    order: number;
    icon?: string;
    personal?: boolean;
    badgeKey?: string;
    /**
     * Menyudagi nom (i18n kaliti, odatda `nav:*`), sahifa sarlavhasidan farq qilsa: maketda menyu
     * «Katalog (FMSI)», sarlavha «Katalog». `nav` namespace'i doim yuklangan — menyu lazy sahifa
     * namespace'ini kutmaydi. Yo'q bo'lsa `title`.
     */
    label?: string;
    /**
     * Shu ruxsat BOR xodimga menyuda ko'rinmaydi (sahifa ochilaveradi). «Mening oyligim» — oddiy
     * xodimga menyuda, adminga esa Xodimlar tabi orqali (`payroll.readAll`).
     */
    hiddenFor?: Permission;
    /**
     * Faqat shu ochiq (public) mantiqiy sozlama `true` bo'lsa menyuda (masalan `/shop` —
     * `shop.enabled`, tz/10 8.7: do'kon standart o'chiq). Sahifa havola orqali ochilaveradi.
     */
    requiresSetting?: 'shop.enabled';
  };
  /** Telefonda (≤ 680 px) menyuda yo'q, havola orqali ochilsa «faqat kompyuterda» (F.14.4). */
  desktopOnly?: boolean;
  /**
   * F.9.5.3: segment almashtirilganda `:id` li sahifa shu ro'yxat yo'liga qaytariladi
   * (masalan `/clients/:id` → `/clients`).
   */
  listPath?: string;
  /**
   * Sahifa chizilishidan oldin yuklanadigan qo'shimcha namespace'lar (sarlavhanikidan tashqari):
   * chunk bilan parallel, shunda birinchi kadrda xom kalit ko'rinmaydi (namespace'lar lazy, F.12.1).
   */
  namespaces?: string[];
  /** Sahifa chunk'ini oldindan yuklash (menyu hover/focus, F.14.1). `page()` o'zi qo'yadi. */
  preload?: () => Promise<unknown>;
  /**
   * Sahifaning asosiy so'rovini oldindan keshga olish (menyu hover/focus/touchstart,
   * `app/layout/navPreload.ts`). Faqat menyuda KO'RINGAN punktga chaqiriladi — menyu ruxsat bo'yicha
   * filtrlangani uchun ruxsatsiz rolga so'rov ketmaydi. Shakl:
   * `prefetch: (qc) => import('@/features/x/queries').then((m) => m.prefetchX(qc))`.
   */
  prefetch?: (qc: QueryClient) => Promise<unknown>;
};

type PageModule = { default: ComponentType };

/** `ns:kalit` → `ns` (namespace'siz kalit — `null`). */
function titleNamespace(title: string | undefined): string | null {
  const i = title?.indexOf(':') ?? -1;
  return title && i > 0 ? title.slice(0, i) : null;
}

/**
 * Lazy sahifa (F.14.1): chunk faqat kirilganda yuklanadi. `handle` statik qoladi (menyu va
 * guard'lar sahifa kodi yuklanmasdan ishlaydi). Har sahifada o'z `errorElement` i bor: xato
 * bo'lsa Shell (menyu, yuqori panel) joyida qoladi, faqat sahifa o'rnida xato ko'rinadi.
 * Sarlavha kalitining namespace'i (va `handle.namespaces`) chunk bilan birga yuklanadi: TopBar sarlavhasi (`users:title`)
 * xom kalit bo'lib ko'rinmaydi (namespace'lar lazy, F.12.1).
 */
export function page(
  load: () => Promise<PageModule>,
  handle: RouteHandle = {},
): Pick<RouteObject, 'lazy' | 'handle' | 'errorElement'> {
  const title = titleNamespace(handle.title);
  const ns = [...new Set([...(title ? [title] : []), ...(handle.namespaces ?? [])])];
  return {
    // Funksiya shakli: obyekt shaklidagi `lazy` ni router yuklagach o'zgartiradi (`lazy.Component =
    // undefined`), statik jadval bir nechta router (testlar) orasida buzilmasin.
    lazy: async () => {
      try {
        const [mod] = await Promise.all([
          load(),
          // Til fayli yuklanmasa ham sahifa ochilaversin (kalit o'rnida zaxira matn).
          ns.length ? loadNamespaces(ns).catch(() => undefined) : undefined,
        ]);
        return { Component: mod.default };
      } catch (error) {
        // `lazy` rad etilsa router marshrutni «hali yuklanmagan» deb qoldiradi va daraxtni ildizgacha
        // kesadi: Shell ham yo'qolib, bo'sh ekran qoladi (jonli sinov, chunk yuklanmaganda).
        // Shuning uchun xato sahifa komponentidan otiladi — `errorElement` uni Shell ichida chizadi.
        const failure = new ChunkLoadError(error);
        return {
          Component: function ChunkFailed(): never {
            throw failure;
          },
        };
      }
    },
    handle: { ...handle, preload: load } satisfies RouteHandle,
    errorElement: <RouteErrorBoundary />,
  };
}
