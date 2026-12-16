// Sahifani oldindan yuklash (silliqlik, F.14.1): lazy chunk + uning til namespace'lari. Menyu
// bandiga hover/focus/touchstart da va brauzer bo'sh paytida (requestIdleCallback) eng ko'p
// ishlatiladigan sahifalar. Bosilganda `lazy()` shu va'dalarni keshdan oladi — kutish yo'q.
import { getQueryClient } from '@/api/queryClient';
import type { RouteHandle } from '@/app/routePage';
import { loadNamespaces } from '@/i18n';

const started = new WeakSet<RouteHandle>();
const PREFETCH_GAP_MS = 10_000;
const prefetchedAt = new WeakMap<RouteHandle, number>();

/**
 * Foydalanuvchi niyati (hover/focus/teginish): chunk + til + asosiy so'rov (`handle.prefetch`,
 * `prefetchQuery` — staleTime ichida bo'lsa so'rov ketmaydi). 10 s da bir martadan ko'p emas.
 */
export function preloadRouteWithData(handle: RouteHandle | undefined): void {
  preloadRoute(handle);
  const prefetch = handle?.prefetch;
  if (!handle || !prefetch) return;
  const now = Date.now();
  if (now - (prefetchedAt.get(handle) ?? 0) < PREFETCH_GAP_MS) return;
  prefetchedAt.set(handle, now);
  prefetch(getQueryClient()).catch(() => undefined);
}

/** `handle.title` (`ns:kalit`) va `handle.namespaces` — sahifa chizilishidan oldin kerak bo'ladigan til fayllari. */
function namespacesOf(handle: RouteHandle): string[] {
  const i = handle.title?.indexOf(':') ?? -1;
  const title = handle.title && i > 0 ? [handle.title.slice(0, i)] : [];
  return [...new Set([...title, ...(handle.namespaces ?? [])])];
}

/** Bir marta: chunk + namespace'lar. Xato jim (bosilganda router qayta urinadi). */
export function preloadRoute(handle: RouteHandle | undefined): void {
  if (!handle?.preload || started.has(handle)) return;
  started.add(handle);
  handle.preload().catch(() => started.delete(handle));
  const ns = namespacesOf(handle);
  if (ns.length) loadNamespaces(ns).catch(() => undefined);
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};
type NetInfo = { saveData?: boolean; effectiveType?: string };

/** Sekin tarmoq yoki «trafikni tejash» — bo'sh vaqtda oldindan yuklamaymiz (faqat hover/focus). */
function lowBandwidth(): boolean {
  const c = (navigator as Navigator & { connection?: NetInfo }).connection;
  return !!c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType ?? ''));
}

/**
 * Brauzer bo'sh paytida menyu sahifalarini birma-bir oldindan yuklaydi (menyu tartibida — yuqoridagilar
 * ko'proq ishlatiladi). Har chaqiriqda bitta: asosiy oqim band qilinmaydi. Bekor qilish funksiyasini qaytaradi.
 */
export function preloadWhenIdle(handles: readonly RouteHandle[], startDelayMs = 2500): () => void {
  const w = window as IdleWindow;
  // Testda (vitest) hamma sahifa chunk'ini jsdom'ga yuklab yubormasin.
  if (import.meta.env.MODE === 'test' || lowBandwidth() || handles.length === 0)
    return () => undefined;
  let i = 0;
  let idleId: number | undefined;
  let cancelled = false;
  const step = () => {
    if (cancelled) return;
    const h = handles[i++];
    if (!h) return;
    preloadRoute(h);
    schedule();
  };
  const schedule = () => {
    // `timeout` yo'q: faqat haqiqatan bo'sh paytda (bosish/aylantirish bilan to'qnashmasin).
    if (w.requestIdleCallback) idleId = w.requestIdleCallback(step);
    else idleId = window.setTimeout(step, 500);
  };
  const timer = window.setTimeout(schedule, startDelayMs);
  return () => {
    cancelled = true;
    clearTimeout(timer);
    if (idleId !== undefined) {
      if (w.cancelIdleCallback) w.cancelIdleCallback(idleId);
      else clearTimeout(idleId);
    }
  };
}
