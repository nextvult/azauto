/**
 * «O'qildi» (2.5.5) so'rovining throttle'i — MODUL darajasida, mijoz bo'yicha (B-15). Mijoz kartasi
 * yuklanayotganda chat sloti skelet ichida chiziladi (karta javobini kutmay, parallel), karta kelgach
 * `CardView` ichida QAYTA mount bo'ladi. Throttle komponent ref'ida bo'lganda bu ikkinchi
 * `POST …/read` edi (production'da ham: StrictMode emas, ikki xil komponent nusxasi).
 */
export const READ_THROTTLE_MS = 2_000;

const sentAt = new Map<string, number>();

/** `true` — so'rov yuborilsin (va vaqt yozib olinadi); `false` — oxirgisidan beri throttle ichida. */
export function takeReadSlot(clientId: string, now: number = Date.now()): boolean {
  if (now - (sentAt.get(clientId) ?? 0) < READ_THROTTLE_MS) return false;
  sentAt.set(clientId, now);
  return true;
}

/** Faqat testlar uchun. */
export function resetReadThrottleForTests(): void {
  sentAt.clear();
}
