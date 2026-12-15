// Hodisa → ovozli signal xaritasi (F.12.3). F0 da ovoz chalinmaydi: fayllar va AudioContext F6 da.
// Faqat xarita va «ovoz yoqilganmi» tekshiruvi tayyor, shunda keyinroq faqat `playSound` ichi to'ldiriladi.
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

/** F0: no-op. F6 da shu yerga AudioContext chaliladi. */
export function playSound(kind: SoundKind): void {
  if (!isSoundEnabled()) return;
  void kind;
}

/** Xaritadagi har hodisaga signal ulaydi. Qaytgan funksiya o'chiradi. */
export function registerSoundHandlers(): () => void {
  const handlers: Record<string, () => void> = {};
  for (const [event, kind] of Object.entries(SOUND_BY_EVENT)) {
    handlers[event] = () => playSound(kind);
  }
  return registerRealtimeHandlers(handlers);
}
