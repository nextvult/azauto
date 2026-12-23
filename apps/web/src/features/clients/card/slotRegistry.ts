import type { Segment } from '@azauto/shared';
import { useSyncExternalStore, type ComponentType } from 'react';

// Karta ichidagi nomlangan joylar (slot): keyingi modullar o'z komponentini shu yerga ulaydi.
// Feature'lar bir-birini import qilmaydi (F.3.1), shuning uchun ulash app qatlamida:
//   registerClientCardSlot('chat', ChatPanel)   // 2-modul
// Ulanmagan slot hech narsa chizmaydi.

export type ClientCardSlotName =
  /** F.6.3: «{ism} shu mijoz bilan ishlayapti» — 2-modul (`presence.*`) bilan F5 to'ldiradi. */
  | 'presence'
  /** Manba 6.8: yozishma va yozish maydoni — 2-modul. */
  | 'chat'
  /** Manba 6.8: vazifa qatori (asosiy vazifa / «+ Vazifa qo'yish») — 3-modul. */
  | 'tasks'
  /** Manba 6.6 / 6.10: xaridlar va takliflar — 4-modul. */
  | 'orders'
  /** Manba 6.1: sarlavhadagi qo'shimcha tugmalar («Prays», «Tovarlar», «+ Buyurtma»). */
  | 'headerActions'
  /** tz/08 6.7: «Avtomatika» bloki (admin, `automation.read`) — 6-modul. */
  | 'automation'
  /** tz/10 8.3.1: optom mijozning do'kon hisobi («Do'kon» tabida) — 8-modul. */
  | 'shopAccount'
  /** Manba 06-1.5, tz/11 9.10.5–9.10.6: sarlavhada qo'ng'iroq va «Qo'ng'iroq natijasi» — 9-modul. */
  | 'telephony';

export type ClientCardSlotProps = {
  clientId: string;
  segment: Segment;
  /** Faol murojaat (`UNSORTED`/`OPEN`/`SPAM`) yoki `null`. */
  dealId: string | null;
};

export type ClientCardSlotComponent = ComponentType<ClientCardSlotProps>;

const slots = new Map<ClientCardSlotName, ClientCardSlotComponent>();
const listeners = new Set<() => void>();
let version = 0;

function emit(): void {
  version += 1;
  for (const l of [...listeners]) l();
}

/** Slotga komponent ulaydi. Qaytgan funksiya ulanishni bekor qiladi. */
export function registerClientCardSlot(
  name: ClientCardSlotName,
  component: ClientCardSlotComponent,
): () => void {
  slots.set(name, component);
  emit();
  return () => {
    if (slots.get(name) === component) {
      slots.delete(name);
      emit();
    }
  };
}

export function subscribeSlots(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export const slotsVersion = (): number => version;
export const getSlot = (name: ClientCardSlotName): ClientCardSlotComponent | undefined =>
  slots.get(name);

/** Testlar uchun: ulangan slotlarni tozalaydi. */
export function resetForTests(): void {
  slots.clear();
  emit();
}

/** Slot ulanganmi (masalan o'ng ustun faqat `orders` ulanganda chiziladi). */
export function useHasClientCardSlot(name: ClientCardSlotName): boolean {
  useSyncExternalStore(subscribeSlots, slotsVersion, slotsVersion);
  return getSlot(name) !== undefined;
}
