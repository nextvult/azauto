import { useSyncExternalStore } from 'react';

/** F.14.4: telefon breakpoint'i — `ui/tokens.css` dagi `--bp-mobile` bilan bir xil. */
export const MOBILE_QUERY = '(max-width: 680px)';

function subscribe(cb: () => void): () => void {
  const mql = window.matchMedia(MOBILE_QUERY);
  mql.addEventListener('change', cb);
  return () => mql.removeEventListener('change', cb);
}

export function useIsMobile(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

/**
 * Maket ≤1100 px (planshet va tor noutbuk): yuqori panelda qidiruv ikonkaga yig'iladi, chap menyu
 * avtomatik ikonka ustuniga o'tadi — aks holda 681–900 px da `/inbox` chat ustuni ~150 px ga tushib,
 * yozish maydoni tugmalari sig'masdi. Saqlangan tanlovga (`menuCollapsed`) tegilmaydi.
 */
export const NARROW_QUERY = '(max-width: 1100px)';

function subscribeNarrow(cb: () => void): () => void {
  const mql = window.matchMedia(NARROW_QUERY);
  mql.addEventListener('change', cb);
  return () => mql.removeEventListener('change', cb);
}

export function useIsNarrow(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false,
  );
}
