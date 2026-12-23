import { useSyncExternalStore } from 'react';
import type { Presence } from '../types';

// `presence.changed` va `conversation.join` ack natijalari (2.14.3). Kesh emas: hodisa tez-tez keladi
// va qator ro'yxat keshiga yozilmaydi. Yozuvlar `expiresAt` o'tgach `usePresence` tomonidan yashiriladi.

const EMPTY: Presence = { viewers: [], typers: [] };

const byClient = new Map<string, Presence>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of listeners) l();
}

export const presenceStore = {
  set: (clientId: string, value: Presence): void => {
    byClient.set(clientId, value);
    notify();
  },
  get: (clientId: string): Presence | undefined => byClient.get(clientId),
  subscribe: (cb: () => void): (() => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
  clear: (): void => {
    byClient.clear();
    notify();
  },
};

/** Suhbat uchun oxirgi ma'lum holat (hodisa kelmagan bo'lsa `undefined`). */
export function useStoredPresence(clientId: string | null | undefined): Presence | undefined {
  return useSyncExternalStore(presenceStore.subscribe, () =>
    clientId ? presenceStore.get(clientId) : undefined,
  );
}

export const EMPTY_PRESENCE = EMPTY;

export function resetForTests(): void {
  byClient.clear();
  listeners.clear();
}
