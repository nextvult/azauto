// «Ilova qilib o'rnatish» (F.13.3, manba 5.3). `beforeinstallprompt` ilova ochilishi bilan kelishi
// mumkin — shuning uchun tinglovchi `initPwa()` da (React chizilishidan oldin) ulanadi va hodisa saqlanadi.
import { useSyncExternalStore } from 'react';
import { isIos, isStandalone } from './support';

type InstallOutcome = 'accepted' | 'dismissed';

/** Chromium hodisasi (standart DOM turlarida yo'q). */
export type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: InstallOutcome }>;
};

type State = { deferred: BeforeInstallPromptEvent | null; installed: boolean };

let state: State = { deferred: null, installed: false };
const listeners = new Set<() => void>();

function set(next: Partial<State>): void {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Bir marta (initPwa). Qaytgan funksiya tinglovchilarni olib tashlaydi. */
export function captureInstallPrompt(target: Window = window): () => void {
  const onPrompt = (e: Event) => {
    // Brauzerning o'z mini-panelini to'xtatib, tugma bosilganda ko'rsatamiz.
    e.preventDefault();
    set({ deferred: e as BeforeInstallPromptEvent });
  };
  const onInstalled = () => set({ deferred: null, installed: true });
  target.addEventListener('beforeinstallprompt', onPrompt);
  target.addEventListener('appinstalled', onInstalled);
  return () => {
    target.removeEventListener('beforeinstallprompt', onPrompt);
    target.removeEventListener('appinstalled', onInstalled);
  };
}

export type InstallPrompt = {
  /** Tugma ko'rinadimi: hali o'rnatilmagan va brauzer taklif bergan (F.13.3). */
  canInstall: boolean;
  /** Ilova sifatida ochilgan (o'rnatilgan ilovada «↻ Yangilash»). */
  isStandalone: boolean;
  /** iOS Safari: tugma yo'q, «Ulashish → Bosh ekranga qo'shish» ko'rsatmasi. */
  showIosHint: boolean;
  /** `prompt()`; hodisa yo'q bo'lsa `unavailable`. */
  promptInstall(): Promise<InstallOutcome | 'unavailable'>;
};

export async function promptInstall(): Promise<InstallOutcome | 'unavailable'> {
  const e = state.deferred;
  if (!e) return 'unavailable';
  // Hodisa bir martalik: qayta ishlatib bo'lmaydi.
  set({ deferred: null });
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === 'accepted') set({ installed: true });
  return outcome;
}

export function useInstallPrompt(): InstallPrompt {
  const s = useSyncExternalStore(subscribe, () => state);
  const standalone = isStandalone();
  return {
    canInstall: !standalone && !s.installed && s.deferred !== null,
    isStandalone: standalone,
    showIosHint: !standalone && !s.installed && isIos(),
    promptInstall,
  };
}

export function resetForTests(): void {
  state = { deferred: null, installed: false };
  listeners.clear();
}
