import { useEffect, useState } from 'react';
import { EXIT_MS } from '@/ui';
import { exitAnimationEnabled } from '@/ui/presence';

export type LeavingRow<T> = { item: T; leaving: boolean };

/** Ro'yxatdan chiqqan qator `EXIT_MS` gacha o'z joyida `leaving` bilan qoladi (so'nadi), keyin olinadi. */
function merge<T extends { id: string }>(
  rows: readonly LeavingRow<T>[],
  items: readonly T[],
): LeavingRow<T>[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out: LeavingRow<T>[] = [];
  const placed = new Set<string>();
  // Yangi tartib asos; chiqayotganlar eski qo'shnisidan keyin qoladi (qator sakramaydi).
  let cursor = 0;
  for (const r of rows) {
    const live = byId.get(r.item.id);
    if (live) {
      // Eski qatorgacha bo'lgan yangi elementlar.
      while (cursor < items.length) {
        const it = items[cursor];
        if (!it) break;
        cursor += 1;
        if (placed.has(it.id)) continue;
        placed.add(it.id);
        out.push({ item: it, leaving: false });
        if (it.id === r.item.id) break;
      }
    } else {
      out.push(r.leaving ? r : { item: r.item, leaving: true });
    }
  }
  for (const it of items) {
    if (!placed.has(it.id)) {
      placed.add(it.id);
      out.push({ item: it, leaving: false });
    }
  }
  return out;
}

/**
 * Vazifa bajarilganda yoki boshqa ustunga ko'chganda qator darhol yo'qolmaydi, yumshoq so'nadi
 * (`.tasks-row[data-state='closed']`). Testda va «harakatni kamaytirish» da — darhol.
 */
export function useLeavingItems<T extends { id: string }>(items: readonly T[]): LeavingRow<T>[] {
  const [rows, setRows] = useState<LeavingRow<T>[]>(() =>
    items.map((item) => ({ item, leaving: false })),
  );
  const [prev, setPrev] = useState(items);
  if (prev !== items) {
    setPrev(items);
    setRows((r) =>
      exitAnimationEnabled() ? merge(r, items) : items.map((item) => ({ item, leaving: false })),
    );
  }
  const hasLeaving = rows.some((r) => r.leaving);
  useEffect(() => {
    if (!hasLeaving) return;
    const id = setTimeout(() => setRows((r) => r.filter((x) => !x.leaving)), EXIT_MS * 2);
    return () => clearTimeout(id);
  }, [hasLeaving]);
  return rows;
}
