import { useSyncExternalStore } from 'react';

// Menyu sanoqlari (F.8.2, 3.19): marshrut `handle.nav.badgeKey` — kalit (`tasksOverdue`), qiymatni
// esa app qatlamida lazy ulangan manba (`featureWiring.tsx` → `NavBadgesSync`, `GET /badges`)
// shu store'ga yozadi. Sidebar feature kodini import qilmaydi (F.3.1).

type Counts = Readonly<Record<string, number>>;

let counts: Counts = {};
const listeners = new Set<() => void>();

/** Manba yangi qiymatlarni beradi (o'zgarmagan bo'lsa ham chaqirilishi mumkin). */
export function setNavBadges(next: Counts): void {
  if (next === counts) return;
  counts = next;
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
  setNavBadges({});
}
