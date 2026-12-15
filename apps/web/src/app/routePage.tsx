import type { Permission, Segment } from '@azauto/shared';
import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { RouteErrorBoundary } from '@/app/pages/RouteErrorBoundary';
import { loadNamespaces } from '@/i18n';

// Marshrut qatorining «qurilish bloklari» (`page()`, `RouteHandle`). `router.tsx` dan alohida:
// feature `routes.tsx` lari (va ularning testlari) shu yerdan oladi, `router.tsx` esa feature
// sahifalarini faqat lazy `import()` bilan yuklaydi — aylanma import (TDZ) yo'q.

export type NavGroup = 'main' | 'sales' | 'manage';

export type RouteHandle = {
  /** Sahifa nomi — i18n kaliti (`nav:deals`). TopBar sarlavhasi va breadcrumb shundan. */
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
   * `badge` — sanoq belgisi hook'i (F.8.2: modul ulanganda; `null` — belgi yo'q).
   */
  nav?: {
    group: NavGroup;
    order: number;
    icon?: string;
    personal?: boolean;
    badge?: () => number | null;
  };
  /** Telefonda (≤ 680 px) menyuda yo'q, havola orqali ochilsa «faqat kompyuterda» (F.14.4). */
  desktopOnly?: boolean;
  /**
   * F.9.5.3: segment almashtirilganda `:id` li sahifa shu ro'yxat yo'liga qaytariladi
   * (masalan `/clients/:id` → `/clients`).
   */
  listPath?: string;
  /**
   * Sahifa sarlavhasini o'zi chizadi (`<h1>`/`<h2>`): ichki layout (masalan Sozlamalar) o'z
   * sarlavhasida bo'lim nomini takrorlamaydi.
   */
  ownHeading?: boolean;
  /** Sahifa chunk'ini oldindan yuklash (menyu hover/focus, F.14.1). `page()` o'zi qo'yadi. */
  preload?: () => Promise<unknown>;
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
 * Sarlavha kalitining namespace'i chunk bilan birga yuklanadi: TopBar sarlavhasi (`users:title`)
 * xom kalit bo'lib ko'rinmaydi (namespace'lar lazy, F.12.1).
 */
export function page(
  load: () => Promise<PageModule>,
  handle: RouteHandle = {},
): Pick<RouteObject, 'lazy' | 'handle' | 'errorElement'> {
  const ns = titleNamespace(handle.title);
  return {
    // Funksiya shakli: obyekt shaklidagi `lazy` ni router yuklagach o'zgartiradi (`lazy.Component =
    // undefined`), statik jadval bir nechta router (testlar) orasida buzilmasin.
    lazy: async () => {
      const [mod] = await Promise.all([
        load(),
        // Til fayli yuklanmasa ham sahifa ochilaversin (kalit o'rnida zaxira matn).
        ns ? loadNamespaces(ns).catch(() => undefined) : undefined,
      ]);
      return { Component: mod.default };
    },
    handle: { ...handle, preload: load } satisfies RouteHandle,
    errorElement: <RouteErrorBoundary />,
  };
}
