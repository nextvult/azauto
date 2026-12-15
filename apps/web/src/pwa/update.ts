// Service worker ro'yxatdan o'tkazish va yangi versiya (F.13.4, 1-manba: SW yangilanishi).
// Yangi SW `waiting` ga o'tsa → `markUpdateAvailable()` (yengil «Yangi versiya bor» paneli).
// «Yangilash» → `SKIP_WAITING` + `controllerchange` kutiladi + sahifa qayta yuklanadi.
import { markUpdateAvailable } from '@/api/version';
import { flushAllAutosaves } from '@/lib/autosave';
import { SW_MESSAGES } from './swLogic';

export const SW_URL = '/sw.js';
/** F.13.4: har 10 daqiqada `update()`. */
export const UPDATE_INTERVAL_MS = 10 * 60_000;
/** `controllerchange` kelmasa ham shuncha kutib qayta yuklanadi (osilib qolmasin). */
export const CONTROLLER_WAIT_MS = 3_000;

let registration: ServiceWorkerRegistration | null = null;
let stopTimers: (() => void) | null = null;

const defaultReload = (): void => window.location.reload();
let reloadImpl: () => void = defaultReload;

/** Test uchun: `window.location.reload` o'rniga. */
export function setPwaReload(fn: (() => void) | null): void {
  reloadImpl = fn ?? defaultReload;
}

function swContainer(): ServiceWorkerContainer | null {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    ? navigator.serviceWorker
    : null;
}

export function getRegistration(): ServiceWorkerRegistration | null {
  return registration;
}

/**
 * Yangilanishni kuzatish. Sahifani boshqarayotgan SW bo'lsagina «yangi versiya» (birinchi o'rnatishda
 * `controller` yo'q — taklif kerak emas).
 */
export function watchRegistration(reg: ServiceWorkerRegistration): void {
  registration = reg;
  const sw = swContainer();
  if (reg.waiting && sw?.controller) markUpdateAvailable();
  reg.addEventListener('updatefound', () => {
    const installing = reg.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' && swContainer()?.controller) markUpdateAvailable();
    });
  });
}

/** F.13.4: fokusga qaytganda va har 10 daqiqada `update()`. Qaytgan funksiya to'xtatadi. */
export function startUpdateChecks(reg: ServiceWorkerRegistration): () => void {
  const check = () => {
    reg.update().catch(() => undefined);
  };
  const timer = setInterval(check, UPDATE_INTERVAL_MS);
  const onVisible = () => {
    if (document.visibilityState === 'visible') check();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Ishlab chiqishda SW yo'q (dev serverda `sw.js` yig'ilmaydi). Xato jim: ilova SW'siz ham ishlaydi. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  const sw = swContainer();
  if (!sw) return null;
  try {
    const reg = await sw.register(SW_URL, { scope: '/' });
    watchRegistration(reg);
    stopTimers?.();
    stopTimers = startUpdateChecks(reg);
    return reg;
  } catch (err) {
    console.warn("[pwa] service worker ro'yxatdan o'tmadi", err);
    return null;
  }
}

/**
 * «Yangilash» (F.13.4): kutayotgan SW bo'lsa `skipWaiting`, yangi SW boshqaruvni olgach qayta
 * yuklash. Yuborilmagan o'zgarishlarni chaqiruvchi oldin yuboradi (`useBanners` → `flushAllAutosaves`).
 */
export async function applyUpdate(): Promise<void> {
  const sw = swContainer();
  const waiting = registration?.waiting;
  if (sw && waiting) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, CONTROLLER_WAIT_MS);
      sw.addEventListener(
        'controllerchange',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
      waiting.postMessage({ type: SW_MESSAGES.skipWaiting });
    });
  }
  reloadImpl();
}

/**
 * O'rnatilgan ilovadagi «↻ Yangilash» (F.13.3): navbat yuboriladi, SW yangisi tekshiriladi,
 * bo'lsa qo'llanadi, sahifa qayta yuklanadi.
 */
export async function reloadWithUpdate(): Promise<void> {
  await flushAllAutosaves();
  try {
    await registration?.update();
  } catch {
    // tarmoq yo'q — baribir qayta yuklaymiz
  }
  await applyUpdate();
}

/** SW `NAVIGATE` xabari (bildirishnoma bosildi, F.13.5) → ilova ichida o'tish. */
export function listenSwMessages(navigate: (to: string) => void): () => void {
  const sw = swContainer();
  if (!sw) return () => undefined;
  const onMessage = (e: MessageEvent) => {
    const data = e.data as { type?: unknown; url?: unknown } | null;
    if (data?.type !== SW_MESSAGES.navigate || typeof data.url !== 'string') return;
    // Faqat ichki yo'l (ochiq yo'naltirish bo'lmasin).
    if (!data.url.startsWith('/') || data.url.startsWith('//')) return;
    navigate(data.url);
  };
  sw.addEventListener('message', onMessage);
  return () => sw.removeEventListener('message', onMessage);
}

export function resetForTests(): void {
  registration = null;
  stopTimers?.();
  stopTimers = null;
  reloadImpl = defaultReload;
}
