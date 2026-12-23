/**
 * Telefonda brauzer «Orqaga» tugmasi (Android orqaga ishorasi) ochiq varaq/oynani yopadi, sahifadan
 * chiqib ketmaydi (B4). Ishlash tartibi:
 * - oyna ochilganda joriy tarix yozuvining nusxasi (URL o'sha, router `key`/`idx` o'sha) belgi bilan
 *   `pushState` qilinadi — React Router buni sezmaydi (pushState `popstate` chiqarmaydi);
 * - `popstate` kelganda qaysi belgiga qaytilgani qaraladi va undan USTDAGI hamma oynalar yuqoridan
 *   pastga yopiladi (ichma-ich oynalar steki); `onBack` `false` qaytarsa (saqlanmagan forma tasdiq
 *   so'radi) oyna ochiq qoladi va belgisi qayta qo'yiladi;
 * - oyna ✕/fon/Esc bilan yopilsa o'z belgisini olib tashlaydi: yuqoridagi ketma-ket yopilgan
 *   belgilar soni bo'yicha bitta `history.go(-n)` (ikki oyna birga yopilsa ham bir marta qaytiladi).
 *   Qaytish keyingi tick'da va router bo'sh bo'lganda bajariladi: oynadagi havola bosilib router
 *   yangi yozuv qo'shgan bo'lsa (joriy yozuv endi belgi emas), hech qayerga qaytilmaydi — aks holda
 *   `back()` boshlangan navigatsiyani bekor qilardi.
 * `popstate` ni qayta ishlash idempotent: o'zimiz chaqirgan `go(-n)` ham shu yo'ldan o'tadi va hech
 * narsa yopmaydi (o'chirilgan yozuvlar stekda yo'q), shuning uchun «e'tiborsiz qoldir» sanog'i kerak emas.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';

const KEY = '__azSheet';

type Entry = {
  id: string;
  /** Belgi nusxa olingan router yozuvi (`key`): bir xil asosdagi belgilar tarixda ketma-ket turadi. */
  base: unknown;
  /** `false` — yopilmadi (belgini qayta qo'yish kerak). */
  onBack: () => boolean | void;
  closed: boolean;
};

/** Router holatini bilish uchun (app/router.tsx ulaydi): navigatsiya ketayotganda qaytilmaydi. */
export type NavigationProbe = {
  busy: () => boolean;
  subscribe: (cb: () => void) => () => void;
};

const stack: Entry[] = [];
let probe: NavigationProbe | null = null;
let listening = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;
/** O'zimiz chaqirgan `go(-n)` ning `popstate` i hali kelmagan: shu paytda yangi `go` qilinmaydi. */
let pendingGo = false;

export function setNavigationProbe(next: NavigationProbe | null): void {
  probe = next;
}

function stateObject(state: unknown): Record<string, unknown> {
  return state && typeof state === 'object' ? (state as Record<string, unknown>) : {};
}

function markerOf(state: unknown): string | undefined {
  const value = stateObject(state)[KEY];
  return typeof value === 'string' ? value : undefined;
}

function baseOf(state: unknown): unknown {
  return stateObject(state).key ?? null;
}

function push(entry: Entry): void {
  window.history.pushState({ ...stateObject(window.history.state), [KEY]: entry.id }, '');
  stack.push(entry);
  if (!listening) {
    window.addEventListener('popstate', onPopState);
    listening = true;
  }
}

function onPopState(event: PopStateEvent): void {
  pendingGo = false;
  const marker = markerOf(event.state);
  const keep = marker ? stack.findIndex((e) => e.id === marker) : -1;
  const popped = stack.splice(keep + 1).reverse();
  for (const entry of popped) {
    if (entry.closed) continue;
    if (entry.onBack() === false) push(entry);
  }
  // Qaytilgan belgi allaqachon yopilgan oynaniki bo'lsa (o'lik yozuv) — undan ham o'tib ketamiz.
  scheduleFlush();
}

/** Yuqoridagi yopilgan belgilarni tarixdan olib tashlaydi (bitta `go(-n)`). */
function flush(): void {
  flushTimer = null;
  if (pendingGo) return; // `popstate` kelganda qayta rejalashtiriladi
  if (probe?.busy()) {
    const off = probe.subscribe(() => {
      if (probe?.busy()) return;
      off();
      scheduleFlush();
    });
    return;
  }
  const top = stack[stack.length - 1];
  if (!top?.closed) return;
  const current = markerOf(window.history.state);
  if (current !== top.id) {
    // Router yangi yozuv qo'shgan (oynadagi havola): orqaga qaytilmaydi, yopilganlar unutiladi.
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i]?.closed) stack.splice(i, 1);
    return;
  }
  let n = 0;
  while (n < stack.length) {
    const entry = stack[stack.length - 1 - n];
    if (!entry?.closed || entry.base !== top.base) break;
    n++;
  }
  stack.splice(stack.length - n, n);
  pendingGo = true;
  window.history.go(-n);
}

function scheduleFlush(): void {
  if (flushTimer === null) flushTimer = setTimeout(flush, 0);
}

/**
 * `active` bo'lganda tarixga belgi qo'yadi; «Orqaga» bosilsa `onBack` chaqiriladi
 * (`false` qaytarsa — oyna ochiq qoldi). `active` o'chganda belgi tarixdan olib tashlanadi.
 */
export function useHistoryBack(active: boolean, onBack: () => boolean | void): void {
  const onBackRef = useRef(onBack);
  useLayoutEffect(() => {
    onBackRef.current = onBack;
  });
  useEffect(() => {
    if (!active) return;
    const entry: Entry = {
      id: `s${++seq}`,
      base: baseOf(window.history.state),
      onBack: () => onBackRef.current(),
      closed: false,
    };
    push(entry);
    return () => {
      entry.closed = true;
      scheduleFlush();
    };
  }, [active]);
}

/** Faqat testlar uchun: modul holatini tozalash. */
export function resetHistoryBack(): void {
  stack.length = 0;
  if (flushTimer !== null) clearTimeout(flushTimer);
  flushTimer = null;
  probe = null;
  pendingGo = false;
}
