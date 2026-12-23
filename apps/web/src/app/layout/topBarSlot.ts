/** `TopBarPortal` joyi ro'yxati (TopBar ro'yxatdan o'tkazadi). */
export const TOPBAR_PAGE_SLOT_ID = 'topbar-page-slot';

let target: HTMLElement | null = null;
const listeners = new Set<() => void>();

/** TopBar joyni ro'yxatdan o'tkazadi (`ref` callback). */
export function registerTopBarPageSlot(el: HTMLElement | null): void {
  if (target === el) return;
  target = el;
  for (const l of listeners) l();
}

export function subscribeTopBarSlot(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export const getTopBarSlot = (): HTMLElement | null => target;
