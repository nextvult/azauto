/**
 * Klaviatura qisqartmalari — bitta markaziy ro'yxat (F.12.5).
 * - `mod+k` — global qidiruv (Ctrl+K, macOS'da Cmd+K), F.12.4;
 * - `escape` — eng ustki ochiq oyna yopiladi (oyna steki), stek bo'sh bo'lsa `useHotkey('escape')` ishlaydi.
 * Matn maydonida yozilayotganda modifikatorsiz harf qisqartmalari ishlamaydi.
 * Hamma qisqartma bitta `keydown` tinglovchisi orqali (har komponent o'z tinglovchisini qo'shmaydi).
 */
import { useEffect, useRef } from 'react';

/** Markaziy ro'yxat: yangi qisqartma shu yerga qo'shiladi. */
export const HOTKEYS = {
  'mod+k': { key: 'k', mod: true, allowInInput: true },
  escape: { key: 'Escape', mod: false, allowInInput: true },
} as const;
export type HotkeyCombo = keyof typeof HOTKEYS;

type Handler = () => void;

const comboHandlers = new Map<HotkeyCombo, Set<{ current: Handler }>>();
const escStack: Array<{ current: Handler }> = [];
let installed = false;

/** Fokus matn kiritish maydonidami (input, textarea, contenteditable). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (target as HTMLInputElement).type;
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(
    type,
  );
}

function isMac(): boolean {
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

export function matchesCombo(e: KeyboardEvent, combo: HotkeyCombo): boolean {
  const def = HOTKEYS[combo];
  if (e.key.toLowerCase() !== def.key.toLowerCase()) return false;
  const modPressed = isMac() ? e.metaKey : e.ctrlKey;
  if (def.mod !== modPressed) return false;
  if (!def.allowInInput && isTypingTarget(e.target)) return false;
  return true;
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.isComposing) return;
  if (matchesCombo(e, 'escape')) {
    const top = escStack[escStack.length - 1];
    if (top) {
      e.preventDefault();
      top.current();
      return;
    }
  }
  for (const [combo, set] of comboHandlers) {
    if (set.size === 0 || !matchesCombo(e, combo)) continue;
    e.preventDefault();
    // Oxirgi ro'yxatdan o'tgan (eng yangi ekran) ishlaydi.
    const last = [...set].pop();
    last?.current();
    return;
  }
}

function ensureInstalled(): void {
  if (installed || typeof document === 'undefined') return;
  document.addEventListener('keydown', onKeyDown);
  installed = true;
}

export function useHotkey(
  combo: HotkeyCombo,
  handler: Handler,
  opts?: { enabled?: boolean },
): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  const enabled = opts?.enabled ?? true;
  useEffect(() => {
    if (!enabled) return;
    ensureInstalled();
    const set = comboHandlers.get(combo) ?? new Set();
    comboHandlers.set(combo, set);
    set.add(ref);
    return () => {
      set.delete(ref);
    };
  }, [combo, enabled]);
}

/**
 * Oyna steki (F.12.5): ochiq oyna o'zini stekka qo'yadi; Esc faqat eng ustkisini yopadi.
 * `enabled = false` (oyna yopiq) bo'lsa stekda turmaydi.
 */
export function useEscStack(onClose: Handler, enabled = true): void {
  const ref = useRef(onClose);
  useEffect(() => {
    ref.current = onClose;
  });
  useEffect(() => {
    if (!enabled) return;
    ensureInstalled();
    escStack.push(ref);
    return () => {
      const i = escStack.lastIndexOf(ref);
      if (i !== -1) escStack.splice(i, 1);
    };
  }, [enabled]);
}

/** Test uchun: ro'yxatlarni tozalash (`resetAppState`). */
export function resetHotkeys(): void {
  comboHandlers.clear();
  escStack.length = 0;
}
