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
/**
 * Bir vaqtda ko'rinadigan eng ko'p toast: ko'p bo'lsa ekran burchagidagi tugmalarni (masalan
 * «Qabul qilish») yopib qo'yadi. Qolganlari navbatda kutadi, ko'ringan biri yopilgach chiqadi.
 */
export const MAX_VISIBLE_TOASTS = 3;
/** Navbat chegarasi: undan oshsa eng eskisi tashlanadi (eskirgan xabar). */
const MAX_QUEUED_TOASTS = 20;

type Pending = ToastItem & { duration: number };

let items: ToastItem[] = [];
let queue: Pending[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit() {
  for (const l of listeners) l();
}

function startTimer(id: number, duration: number) {
  const prev = timers.get(id);
  if (prev) clearTimeout(prev);
  timers.delete(id);
  if (duration > 0)
    timers.set(
      id,
      setTimeout(() => dismiss(id), duration),
    );
}

function show(p: Pending) {
  items = [...items, { id: p.id, tone: p.tone, message: p.message }];
  startTimer(p.id, p.duration);
}

/** Bo'shagan joylarga navbatdagilarni chiqaradi. */
function promote() {
  while (items.length < MAX_VISIBLE_TOASTS && queue.length > 0) show(queue.shift()!);
}

function dismiss(id: number) {
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.delete(id);
  items = items.filter((i) => i.id !== id);
  queue = queue.filter((i) => i.id !== id);
  promote();
  emit();
}

function push(tone: ToastTone, message: string, opts?: ToastOptions): number {
  const duration = opts?.durationMs ?? DEFAULT_DURATION[tone];
  // Bir xil xabar (masalan bitta hodisa ikki manbadan) ikkinchi marta chiqmaydi: ko'rinib turgani
  // vaqtini yangilaydi, navbatdagisi o'z o'rnida qoladi.
  const same = (i: ToastItem) => i.tone === tone && i.message === message;
  const visible = items.find(same);
  if (visible) {
    startTimer(visible.id, duration);
    return visible.id;
  }
  const queued = queue.find(same);
  if (queued) return queued.id;

  const p: Pending = { id: ++seq, tone, message, duration };
  if (items.length >= MAX_VISIBLE_TOASTS && tone === 'error') {
    // Xato navbatda yo'qolib qolmasin: eng eski xato bo'lmagan toast o'rnini bo'shatadi.
    const old = items.find((i) => i.tone !== 'error');
    if (old) {
      const t = timers.get(old.id);
      if (t) clearTimeout(t);
      timers.delete(old.id);
      items = items.filter((i) => i.id !== old.id);
    }
  }
  if (items.length < MAX_VISIBLE_TOASTS) show(p);
  else queue = [...queue, p].slice(-MAX_QUEUED_TOASTS);
  emit();
  return p.id;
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
    queue = [];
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
