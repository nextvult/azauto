// Hodisa → handler registri (F.6.2). Feature'lar o'z handlerini shu yerda ro'yxatdan o'tkazadi;
// socket modulini ham, bir-birini ham bilmaydi (inversiya).
import { hashKey, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { getQueryClient } from '@/api/queryClient';
import type { ServerEventName, ServerEvents } from './events';

export type RealtimeContext = {
  queryClient: QueryClient;
  /** 300 ms oynada birlashtirilgan bekor qilish (F.6.2.1). */
  invalidate(key: QueryKey): void;
};

export type RealtimeHandlers = {
  [E in ServerEventName]?: (payload: ServerEvents[E], ctx: RealtimeContext) => void;
};

type AnyHandler = (payload: never, ctx: RealtimeContext) => void;

/** Registry socket'dan faqat shuni talab qiladi (testda mock ham mos keladi). */
export type BindableSocket = {
  on(event: string, listener: (...args: never[]) => void): unknown;
  off(event: string, listener?: (...args: never[]) => void): unknown;
};

const handlers = new Map<string, Set<AnyHandler>>();
/** Socket'ga bog'langan hodisa tinglovchilari: hodisa → bitta umumiy dispatcher. */
const dispatchers = new Map<string, (payload: unknown) => void>();
let bound: BindableSocket | null = null;

function context(): RealtimeContext {
  return { queryClient: getQueryClient(), invalidate: invalidateCoalesced };
}

function dispatch(event: string, payload: unknown): void {
  const set = handlers.get(event);
  if (!set) return;
  const ctx = context();
  // Nusxa: handler o'zini o'chirsa yoki yangisini qo'shsa, aylanish buzilmasin.
  for (const fn of [...set]) {
    try {
      (fn as (p: unknown, c: RealtimeContext) => void)(payload, ctx);
    } catch (err) {
      // Bitta feature xatosi qolganlarini to'xtatmasin. Production'da faqat hodisa nomi (audit X-8:
      // zod xatosi payload qiymatlarini — telefon, ism — konsolga chiqarmasin).
      if (import.meta.env.PROD) console.error(`[realtime] "${event}" handleri xato berdi`);
      else console.error(`[realtime] "${event}" handleri xato berdi`, err);
    }
  }
}

function bindEvent(event: string): void {
  if (!bound || dispatchers.has(event)) return;
  const listener = (payload: unknown) => dispatch(event, payload);
  dispatchers.set(event, listener);
  bound.on(event, listener);
}

function unbindEvent(event: string): void {
  const listener = dispatchers.get(event);
  if (!listener) return;
  dispatchers.delete(event);
  bound?.off(event, listener);
}

/**
 * Bir hodisaga bir nechta feature ro'yxatdan o'tishi mumkin. Qaytgan funksiya hammasini o'chiradi.
 * Socket allaqachon ulangan bo'lsa ham yangi handler darhol ishlaydi.
 */
export function registerRealtimeHandlers(h: RealtimeHandlers): () => void {
  const added: Array<[string, AnyHandler]> = [];
  for (const [event, fn] of Object.entries(h)) {
    if (typeof fn !== 'function') continue;
    let set = handlers.get(event);
    if (!set) handlers.set(event, (set = new Set()));
    // Bir xil funksiya ikki marta qo'shilsa ham o'chirish funksiyasi to'g'ri ishlashi uchun alohida o'ram.
    const wrapped: AnyHandler = (p, c) => (fn as (p: never, c: RealtimeContext) => void)(p, c);
    set.add(wrapped);
    added.push([event, wrapped]);
    bindEvent(event);
  }
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    for (const [event, fn] of added) {
      const set = handlers.get(event);
      if (!set) continue;
      set.delete(fn);
      if (set.size === 0) {
        handlers.delete(event);
        unbindEvent(event);
      }
    }
  };
}

/** Socket yaratilganda (`socket.ts`) chaqiriladi: ro'yxatdagi hamma hodisa bog'lanadi. */
export function attachRegistry(socket: BindableSocket): void {
  detachRegistry();
  bound = socket;
  for (const event of handlers.keys()) bindEvent(event);
}

/** Socket yopilganda tinglovchilar olinadi; ro'yxatdagi handlerlar saqlanadi (keyingi login uchun). */
export function detachRegistry(): void {
  if (!bound) return;
  for (const event of [...dispatchers.keys()]) unbindEvent(event);
  bound = null;
}

// --- Yig'ib bekor qilish (F.6.2.1) ---

export const COALESCE_MS = 300;

const pending = new Map<string, QueryKey>();
let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * Bir xil key'ni bekor qilish 300 ms oynada bittaga birlashadi: 30 hodisa — 1 so'rov.
 * Oyna birinchi chaqiruvdan boshlanadi (debounce emas): hodisalar to'xtamasa ham ro'yxat kechikib qolmaydi.
 * `invalidateQueries` standart `refetchType: 'active'` bilan: faol observer yo'q bo'lsa query faqat
 * eskirgan deb belgilanadi, so'rov ketmaydi (F.6.2.4).
 */
export function invalidateCoalesced(key: QueryKey): void {
  pending.set(hashKey(key), key);
  timer ??= setTimeout(flushCoalesced, COALESCE_MS);
}

/** Kutayotgan bekor qilishlarni darhol bajaradi. */
export function flushCoalesced(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (pending.size === 0) return;
  const keys = [...pending.values()];
  pending.clear();
  const qc = getQueryClient();
  for (const queryKey of keys) void qc.invalidateQueries({ queryKey });
}

/** Sessiya tugaganda kutayotgan bekor qilishlar tashlanadi (kesh baribir tozalanadi). */
export function cancelCoalesced(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  pending.clear();
}

/** Faqat testlar uchun: hamma holatni tozalaydi. */
export function resetForTests(): void {
  detachRegistry();
  handlers.clear();
  cancelCoalesced();
}
