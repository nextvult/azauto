// Hodisa → ovozli signal xaritasi (F.12.3). Ijro (fayllar, AudioContext, avtoplay qoidasi, takror
// signal filtri) `features/notifications/sound.ts` da: u yuqori qatlam, shuning uchun ilova ishga
// tushganda `setSoundPlayer(...)` bilan ulanadi (inversiya, `main.tsx`). Ulanmagan bo'lsa — jim.
import { storage } from '@/lib/storage';
import type { ServerEventName } from './events';
import { registerRealtimeHandlers } from './registry';

/** `message` — ikki ohangli; `alert` — qo'ng'iroq o'tkazib yuborildi / ogohlantirish; `form` — forma arizasi (qo'ng'iroq ohangi). */
export type SoundKind = 'message' | 'alert' | 'form';

/**
 * 0–1 modulda faqat shu ikkitasi (F.12.3). Xabar (2-modul) va qo'ng'iroq (9-modul) hodisalari
 * o'sha modullar ulanganda qo'shiladi. Filtrni (faqat o'zining yoki mas'ulsiz) server qiladi (F.6.2.3).
 */
export const SOUND_BY_EVENT: Partial<Record<ServerEventName, SoundKind>> = {
  'form.submitted': 'form',
  'deal.created': 'message',
};

/** Menyudagi tanlov (F.12.3). Hali tanlanmagan bo'lsa o'chiq: brauzer ruxsati foydalanuvchi yoqqanda so'raladi. */
export function isSoundEnabled(): boolean {
  return storage.get('sound') === true;
}

export type SoundPlayer = (kind: SoundKind) => void;

let player: SoundPlayer | null = null;

/** Ijrochini ulaydi (`null` — o'chiradi). */
export function setSoundPlayer(fn: SoundPlayer | null): void {
  player = fn;
}

/** Ovoz yoqiq bo'lsa ulangan ijrochiga beradi. */
export function playSound(kind: SoundKind): void {
  if (!isSoundEnabled() || !player) return;
  player(kind);
}

/** Xaritadagi har hodisaga signal ulaydi. Qaytgan funksiya o'chiradi. */
export function registerSoundHandlers(): () => void {
  const handlers: Record<string, () => void> = {};
  for (const [event, kind] of Object.entries(SOUND_BY_EVENT)) {
    handlers[event] = () => playSound(kind);
  }
  return registerRealtimeHandlers(handlers);
}

/** Testlar uchun. */
export function resetForTests(): void {
  player = null;
}
