/**
 * Toast store (F.1.2); ko'rinishi `Toaster.tsx`. `toast.success/error/info(matn)` — matn TARJIMA QILINGAN bo'ladi
 * (chaqiruvchi `t(...)` yoki `errorMessage(e)` beradi). Xato — `role="alert"`, boshqalari — `role="status"`.
 */
import { useSyncExternalStore } from 'react';

export type ToastTone = 'success' | 'error' | 'info';
export interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}
export interface ToastOptions {
  /** ms; 0 — o'zi yopilmaydi. Standart: xato 8 s, boshqalar 5 s. */
  durationMs?: number;
}

const DEFAULT_DURATION: Record<ToastTone, number> = { success: 5000, info: 5000, error: 8000 };
/** Bir vaqtda ko'rinadigan eng ko'p toast. */
const MAX_TOASTS = 5;

let items: ToastItem[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit() {
  for (const l of listeners) l();
}

function dismiss(id: number) {
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.delete(id);
  items = items.filter((i) => i.id !== id);
  emit();
}

function push(tone: ToastTone, message: string, opts?: ToastOptions): number {
  const id = ++seq;
  items = [...items, { id, tone, message }].slice(-MAX_TOASTS);
  const duration = opts?.durationMs ?? DEFAULT_DURATION[tone];
  if (duration > 0)
    timers.set(
      id,
      setTimeout(() => dismiss(id), duration),
    );
  emit();
  return id;
}

export const toastStore = {
  getSnapshot: (): readonly ToastItem[] => items,
  subscribe: (cb: () => void): (() => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
  dismiss,
  clear(): void {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    items = [];
    emit();
  },
};

export const toast = {
  success: (message: string, opts?: ToastOptions) => push('success', message, opts),
  error: (message: string, opts?: ToastOptions) => push('error', message, opts),
  info: (message: string, opts?: ToastOptions) => push('info', message, opts),
  dismiss,
};

export function useToasts(): readonly ToastItem[] {
  return useSyncExternalStore(toastStore.subscribe, toastStore.getSnapshot, toastStore.getSnapshot);
}
