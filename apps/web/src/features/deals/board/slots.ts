import { createContext, useContext, useSyncExternalStore, type ComponentType } from 'react';
import type { DealCard } from '../types';

// Kartochkadagi «asosiy vazifa» joyi (1.6.4, F.8.5). 3-modul (F6, vazifalar) o'z komponentini
// app qatlamida beradi — deals feature tasks'ni import qilmaydi. Ikki yo'l:
// - `registerBoardSlots({ PrimaryTask, Legend })` — ilova bo'yicha (app/featureWiring.ts);
// - `<BoardSlotsProvider value={…}>` — bitta daraxt uchun (testlar); ro'yxatdagidan ustun.
// Berilmasa standart ko'rinish: muddat va «muddati o'tdi» belgisi (primaryTask `null` — hech narsa).

export type PrimaryTaskSlotProps = { card: DealCard };
export type BoardSlots = {
  PrimaryTask?: ComponentType<PrimaryTaskSlotProps>;
  /** Doska ostidagi izoh qatoriga qo'shimcha belgilar (3-modul: vazifa chiplari, maket `.sv-oyoq`). */
  Legend?: ComponentType;
};

const SlotsContext = createContext<BoardSlots>({});

export const BoardSlotsProvider = SlotsContext.Provider;

let registered: BoardSlots = {};
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of [...listeners]) l();
}

/** Ilova bo'yicha slotlarni ulaydi. Qaytgan funksiya ulanishni bekor qiladi. */
export function registerBoardSlots(slots: BoardSlots): () => void {
  registered = { ...registered, ...slots };
  emit();
  return () => {
    const next = { ...registered };
    for (const k of Object.keys(slots) as Array<keyof BoardSlots>) {
      if (next[k] === slots[k]) delete next[k];
    }
    registered = next;
    emit();
  };
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const getRegistered = (): BoardSlots => registered;

export function useBoardSlots(): BoardSlots {
  const fromContext = useContext(SlotsContext);
  const fromRegistry = useSyncExternalStore(subscribe, getRegistered, getRegistered);
  return { ...fromRegistry, ...fromContext };
}

/** Testlar uchun: ulangan slotlarni tozalaydi. */
export function resetForTests(): void {
  registered = {};
  emit();
}
