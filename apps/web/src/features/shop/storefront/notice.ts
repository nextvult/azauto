import { useSyncExternalStore } from 'react';

/** Qisqa holat xabari («Savatchaga qo'shildi», xato) — sahifa pastida, 4 soniya. */
let current: { text: string; tone: 'ok' | 'error'; id: number } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of [...listeners]) l();
}

export function showNotice(text: string, tone: 'ok' | 'error' = 'ok'): void {
  seq += 1;
  current = { text, tone, id: seq };
  clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    emit();
  }, 4000);
  emit();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const get = () => current;

export function useNotice() {
  return useSyncExternalStore(subscribe, get, get);
}

export function resetForTests(): void {
  clearTimeout(timer);
  current = null;
  listeners.clear();
}
