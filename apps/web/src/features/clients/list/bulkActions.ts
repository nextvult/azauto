import type { Permission } from '@azauto/shared';
import { useSyncExternalStore, type ComponentType } from 'react';

// Mijozlar ro'yxatidagi ommaviy amallar paneliga boshqa modullar qo'shadigan tugmalar (slot).
// Masalan 3-modul: «Vazifa qo'yish» (`tasks.bulk`, 3.9). Feature'lar bir-birini import qilmaydi
// (F.3.1): ulash app qatlamida — `registerClientsBulkAction(...)` (`app/featureWiring.ts`).

export type ClientsBulkActionProps = {
  /** Tanlangan mijozlar (takrorsiz, ≤ `BULK_MAX`). */
  clientIds: readonly string[];
  /** Amal tugagach tanlovni tozalash. */
  onDone: () => void;
};

export type ClientsBulkAction = {
  key: string;
  /** Tugma faqat shu ruxsat bilan ko'rinadi (tanlash ustuni ham shu bilan yoqiladi). */
  permission: Permission;
  Component: ComponentType<ClientsBulkActionProps>;
};

let actions: readonly ClientsBulkAction[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of [...listeners]) l();
}

export function registerClientsBulkAction(action: ClientsBulkAction): () => void {
  actions = [...actions.filter((a) => a.key !== action.key), action];
  emit();
  return () => {
    if (!actions.includes(action)) return;
    actions = actions.filter((a) => a !== action);
    emit();
  };
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const getActions = (): readonly ClientsBulkAction[] => actions;

export function useClientsBulkActions(): readonly ClientsBulkAction[] {
  return useSyncExternalStore(subscribe, getActions, getActions);
}

/** Testlar uchun. */
export function resetForTests(): void {
  actions = [];
  emit();
}
