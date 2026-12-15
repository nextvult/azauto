import { createContext, useContext, type ComponentType } from 'react';
import type { DealCard } from '../types';

// Kartochkadagi «asosiy vazifa» joyi (1.6.4, F.8.5). 3-modul (F6, vazifalar) o'z komponentini
// app qatlamida `<BoardSlotsProvider>` orqali beradi — deals feature tasks'ni import qilmaydi.
// Berilmasa standart ko'rinish: muddat va «muddati o'tdi» belgisi (primaryTask `null` — hech narsa).

export type PrimaryTaskSlotProps = { card: DealCard };
export type BoardSlots = { PrimaryTask?: ComponentType<PrimaryTaskSlotProps> };

const SlotsContext = createContext<BoardSlots>({});

export const BoardSlotsProvider = SlotsContext.Provider;

export function useBoardSlots(): BoardSlots {
  return useContext(SlotsContext);
}
