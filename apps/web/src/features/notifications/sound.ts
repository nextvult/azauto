// Ovozli signal ijrosi (F.12.3, manba 3.4). `@/realtime/sounds` dagi `playSound` hozircha no-op:
// u shu yerdagi `playNotificationSound` ga ulanadi (asosiy sessiya, `setSoundPlayer` taklifi).
//
// Qoidalar:
// - menyudagi «Ovozli bildirishnoma» o'chiq bo'lsa — chalinmaydi (`@/app/preferences`);
// - brauzer avtoplay cheklovi: foydalanuvchi sahifa bilan birinchi marta o'zaro ta'sir qilmaguncha
//   chalinmaydi; `AudioContext` shu birinchi bosishda «ochiladi»;
// - manba: signal «ekran ochiq paytda»; sahifa orqa fonda va ekran bildirishnomasiga ruxsat bor bo'lsa
//   signal o'rniga kompyuter bildirishnomasi chiqadi (F.13.6, uning o'z ovozi bor) — ikki marta
//   chalinmasin. Ruxsat yo'q bo'lsa orqa fonda ham signal chalinadi (aks holda xodim bilmay qoladi);
// - bir hodisa ikki yo'ldan kelishi mumkin (`form.submitted` va `FORM_SUBMITTED` bildirishnomasi):
//   bir xil signal 1,5 s ichida takrorlanmaydi.
import type { NotificationSound } from '@azauto/shared';
import { isSoundEnabled } from '@/app/preferences';
import { canShowDesktopNotification, isPageHidden } from '@/pwa';

export type SoundKind = NotificationSound;

/** Ovoz fayllari `public/sounds/` da (F.12.3); dizayner almashtiradi. */
export const SOUND_URLS: Record<SoundKind, string> = {
  message: '/sounds/message.wav',
  alert: '/sounds/alert.wav',
  form: '/sounds/form.wav',
};

export const SOUND_THROTTLE_MS = 1_500;

/** Ijro qatlami (testda almashtiriladi). */
export type SoundBackend = { unlock(): void; play(kind: SoundKind): void };

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | undefined {
  if (typeof AudioContext !== 'undefined') return AudioContext;
  return (window as Window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
}

/**
 * Fayl `<audio>` bilan o'qiladi va `AudioContext` orqali chiqariladi: kontekst foydalanuvchi
 * harakatida `resume()` qilinadi (Safari/Chrome avtoplay qoidasi). `fetch` ishlatilmaydi (F.2.2).
 */
export function createAudioBackend(): SoundBackend {
  let ctx: AudioContext | null = null;
  const elements = new Map<SoundKind, HTMLAudioElement>();

  const element = (kind: SoundKind): HTMLAudioElement => {
    let el = elements.get(kind);
    if (!el) {
      el = new Audio(SOUND_URLS[kind]);
      el.preload = 'auto';
      elements.set(kind, el);
      if (ctx) {
        try {
          ctx.createMediaElementSource(el).connect(ctx.destination);
        } catch {
          // kontekstga ulanmasa ham element o'zi chaladi
        }
      }
    }
    return el;
  };

  return {
    unlock() {
      const Ctor = audioContextCtor();
      if (!ctx && Ctor) ctx = new Ctor();
      ctx?.resume().catch(() => undefined);
      // Fayllar oldindan yuklansin (birinchi signal kechikmasin).
      for (const kind of Object.keys(SOUND_URLS) as SoundKind[]) element(kind);
    },
    play(kind) {
      if (ctx?.state === 'suspended') ctx.resume().catch(() => undefined);
      const el = element(kind);
      el.currentTime = 0;
      el.play().catch(() => undefined);
    },
  };
}

let backend: SoundBackend | null = null;
let unlocked = false;
const lastPlayed = new Map<SoundKind, number>();

function getBackend(): SoundBackend {
  backend ??= createAudioBackend();
  return backend;
}

/** Test uchun: soxta ijro qatlami (`null` — standart). */
export function setSoundBackend(b: SoundBackend | null): void {
  backend = b;
}

export function isSoundUnlocked(): boolean {
  return unlocked;
}

const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend'] as const;

/**
 * Birinchi o'zaro ta'sirda ovozni «ochish». Ilova ochilishi bilan bir marta ulanadi; qaytgan
 * funksiya tinglovchilarni olib tashlaydi.
 */
export function initSoundUnlock(target: Window = window): () => void {
  if (unlocked) return () => undefined;
  const onFirst = () => {
    unlocked = true;
    getBackend().unlock();
    off();
  };
  const off = () => {
    for (const ev of UNLOCK_EVENTS) target.removeEventListener(ev, onFirst, true);
  };
  for (const ev of UNLOCK_EVENTS) target.addEventListener(ev, onFirst, true);
  return off;
}

/** Shu tabda signal chalinsinmi (yuqoridagi qoidalar, ovoz yoqiq deb hisoblanganda). */
export function shouldPlayHere(): boolean {
  return !isPageHidden() || !canShowDesktopNotification();
}

/** Signal; chalindimi — `true`. */
export function playNotificationSound(kind: SoundKind, now: number = Date.now()): boolean {
  if (!isSoundEnabled() || !unlocked || !shouldPlayHere()) return false;
  const last = lastPlayed.get(kind);
  if (last !== undefined && now - last < SOUND_THROTTLE_MS) return false;
  lastPlayed.set(kind, now);
  try {
    getBackend().play(kind);
  } catch {
    return false;
  }
  return true;
}

export function resetForTests(): void {
  backend = null;
  unlocked = false;
  lastPlayed.clear();
}
