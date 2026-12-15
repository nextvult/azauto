import { useSyncExternalStore } from 'react';

/** F.10 «sekin aloqa» bosqichlari: 0,3 s / 4 s / 15 s. */
export type NetworkStage = 'idle' | 'slow1' | 'slow2' | 'timeout';

/**
 * So'rov qanday tugagani (apiClient beradi):
 * `ok` — 2xx/3xx; `http` — 4xx (server javob berdi); `server` — 5xx;
 * `network` — javob yo'q; `timeout` — vaqt tugadi; `aborted` — foydalanuvchi/Query bekor qildi.
 */
export type RequestOutcome = 'ok' | 'http' | 'server' | 'network' | 'timeout' | 'aborted';

const SLOW1_MS = 300;
const SLOW2_MS = 4_000;
const TIMEOUT_MS = 15_000; // F.16.5

const active = new Map<number, number>(); // id → boshlanish vaqti (performance.now)
let nextId = 1;
/** «Server javob bermadi»: so'rov `TIMEOUT` bilan tugagan va hali server javob bermagan. */
let timedOut = false;
/** F.10 «Server bilan aloqa yo'q»: oxirgi yozuvchi so'rov javobsiz/5xx tugagan, keyin muvaffaqiyat yo'q. */
let unreachable = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let stage: NetworkStage = 'idle';
const listeners = new Set<() => void>();

function now(): number {
  return performance.now();
}

function oldestStart(): number | null {
  let min: number | null = null;
  for (const t of active.values()) if (min === null || t < min) min = t;
  return min;
}

function computeStage(): NetworkStage {
  if (timedOut) return 'timeout';
  const start = oldestStart();
  if (start === null) return 'idle';
  const elapsed = now() - start;
  if (elapsed >= TIMEOUT_MS) return 'timeout';
  if (elapsed >= SLOW2_MS) return 'slow2';
  if (elapsed >= SLOW1_MS) return 'slow1';
  return 'idle';
}

function emit(): void {
  for (const cb of listeners) cb();
}

/**
 * F.10.2: davomiy `setInterval` yo'q. Faqat faol so'rov bo'lsa, eng eski so'rovning keyingi
 * chegarasigacha bitta `setTimeout` qo'yiladi.
 */
function schedule(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  const start = oldestStart();
  if (start === null) return;
  const elapsed = now() - start;
  const next = [SLOW1_MS, SLOW2_MS, TIMEOUT_MS].find((t) => t > elapsed);
  if (next === undefined) return;
  timer = setTimeout(
    () => {
      timer = null;
      update();
    },
    Math.max(0, next - elapsed),
  );
}

function update(force = false): void {
  const s = computeStage();
  schedule();
  if (s !== stage || force) {
    stage = s;
    emit();
  }
}

export const networkActivity = {
  getStage: (): NetworkStage => stage,
  isServerUnreachable: (): boolean => unreachable,
  /** Faol so'rovlar soni. */
  activeCount: (): number => active.size,
  subscribe: (cb: () => void): (() => void) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  /** apiClient: so'rov boshlandi. */
  begin: (): number => {
    const id = nextId++;
    active.set(id, now());
    update();
    return id;
  },
  /** apiClient: so'rov tugadi. `write` — `GET` bo'lmagan (saqlash) so'rov. */
  end: (id: number, outcome: RequestOutcome, write: boolean): void => {
    active.delete(id);
    const prevUnreachable = unreachable;
    if (outcome === 'ok' || outcome === 'http' || outcome === 'server') timedOut = false;
    if (outcome === 'timeout') timedOut = true;
    if (outcome === 'ok') unreachable = false;
    else if (write && (outcome === 'network' || outcome === 'timeout' || outcome === 'server')) {
      unreachable = true;
    }
    update(prevUnreachable !== unreachable);
  },
  reset: (): void => {
    active.clear();
    timedOut = false;
    unreachable = false;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    const changed = stage !== 'idle';
    stage = 'idle';
    if (changed) emit();
  },
};

export function useNetworkStage(): NetworkStage {
  return useSyncExternalStore(networkActivity.subscribe, networkActivity.getStage);
}

export function useServerUnreachable(): boolean {
  return useSyncExternalStore(networkActivity.subscribe, networkActivity.isServerUnreachable);
}
