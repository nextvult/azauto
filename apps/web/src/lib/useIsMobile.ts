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
