import { useSyncExternalStore } from 'react';

// Menyu sanoqlari (F.8.2, 3.19): marshrut `handle.nav.badgeKey` — kalit (`tasksOverdue`), qiymatni
// esa app qatlamida lazy ulangan manba (`featureWiring.tsx` → `NavBadgesSync`, `GET /badges`)
// shu store'ga yozadi. Sidebar feature kodini import qilmaydi (F.3.1).

type Counts = Readonly<Record<string, number>>;

let counts: Counts = {};
/** Bir nechta manba (`GET /badges`, «Yangi kelganlar» soni): har biri o'z kalitlarini yozadi. */
const sources = new Map<string, Counts>();
const listeners = new Set<() => void>();

/**
 * Manba yangi qiymatlarni beradi (o'zgarmagan bo'lsa ham chaqirilishi mumkin). `source` — manba
 * nomi: boshqa manbaning kalitlari o'chib ketmaydi. Bo'sh obyekt — manba o'z kalitlarini olib tashlaydi.
 */
export function setNavBadges(next: Counts, source = 'badges'): void {
  if (sources.get(source) === next) return;
  if (Object.keys(next).length === 0) sources.delete(source);
  else sources.set(source, next);
  counts = Object.assign({}, ...sources.values()) as Counts;
  for (const l of [...listeners]) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const getCounts = (): Counts => counts;

/** Sanoq; yo'q yoki 0 bo'lsa `null` (belgi chizilmaydi). */
export function useNavBadge(key: string | undefined): number | null {
  const all = useSyncExternalStore(subscribe, getCounts, getCounts);
  const n = key ? all[key] : undefined;
  return typeof n === 'number' && n > 0 ? n : null;
}

export function resetForTests(): void {
  sources.clear();
  counts = {};
  for (const l of [...listeners]) l();
}

/** Bir nechta kalit yig'indisi («Yana» tugmasi, F.16.23); 0 bo'lsa `null`. */
export function useNavBadgeSum(keys: readonly string[]): number | null {
  const all = useSyncExternalStore(subscribe, getCounts, getCounts);
  let sum = 0;
  for (const k of keys) {
    const n = all[k];
    if (typeof n === 'number' && n > 0) sum += n;
  }
  return sum > 0 ? sum : null;
}
