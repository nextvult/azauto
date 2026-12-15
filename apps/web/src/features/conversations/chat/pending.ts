import type { Message } from '../types';

// O'z xabarimning aks-sadosi (F.6.2.2). Server xabar DTO'sida `clientMessageId` yo'q, socket
// `message.created` esa POST javobidan OLDIN kelishi mumkin. Shuning uchun shu tabda yuborish
// ketayotgan paytda kelgan O'Z xabarlarim (muallif = men) ushlab turiladi: POST javobi optimistic
// xabarni almashtiradi, ushlanganlar esa yuborishlar tugagach `id` bo'yicha (takrorsiz) qo'shiladi.

type Entry = { inflight: number; held: Map<string, Message> };
const byClient = new Map<string, Entry>();

function entry(clientId: string): Entry {
  let e = byClient.get(clientId);
  if (!e) byClient.set(clientId, (e = { inflight: 0, held: new Map() }));
  return e;
}

export function beginSend(clientId: string): void {
  entry(clientId).inflight++;
}

/** Yuborish tugadi. Oxirgisi bo'lsa ushlangan xabarlar qaytadi (keshga qo'shish uchun). */
export function endSend(clientId: string): Message[] {
  const e = byClient.get(clientId);
  if (!e) return [];
  e.inflight = Math.max(0, e.inflight - 1);
  if (e.inflight > 0) return [];
  const held = [...e.held.values()];
  byClient.delete(clientId);
  return held;
}

/** `true` — xabar ushlandi (hozir keshga qo'shilmaydi). */
export function holdIfSending(message: Message, myUserId: string | undefined): boolean {
  const e = byClient.get(message.clientId);
  if (!e || e.inflight === 0 || !myUserId) return false;
  if (message.authorType !== 'USER' || message.author?.id !== myUserId) return false;
  e.held.set(message.id, message);
  return true;
}

/** Ushlangan xabarga `message.updated` keldi — o'zgarish yo'qolmasin. */
export function patchHeld(clientId: string, id: string, changes: Record<string, unknown>): boolean {
  const m = byClient.get(clientId)?.held.get(id);
  if (!m) return false;
  byClient.get(clientId)!.held.set(id, { ...m, ...changes });
  return true;
}

export function resetForTests(): void {
  byClient.clear();
}
