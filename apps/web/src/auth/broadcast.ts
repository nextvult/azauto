/**
 * Tablar orasidagi xabar (F.4.3.10, F.4.5.3). Faqat `logout` uzatiladi — token hech qachon uzatilmaydi.
 */

export type AuthBroadcastMessage = { type: 'logout' };

const CHANNEL = 'auth';

let channel: BroadcastChannel | null = null;
const handlers = new Set<(msg: AuthBroadcastMessage) => void>();

function isMessage(v: unknown): v is AuthBroadcastMessage {
  return typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'logout';
}

function dispatch(e: MessageEvent): void {
  if (!isMessage(e.data)) return;
  for (const h of [...handlers]) h(e.data);
}

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL);
    channel.addEventListener('message', dispatch);
    // Node muhitida ochiq kanal jarayonni ushlab turmasin.
    const ch: unknown = channel;
    if (typeof ch === 'object' && ch !== null && 'unref' in ch && typeof ch.unref === 'function') {
      (ch.unref as () => void).call(ch);
    }
  }
  return channel;
}

/** Kanalni ochadi (boot/login): shundan keyin boshqa tab xabarlari qabul qilinadi. */
export function startAuthBroadcast(): void {
  getChannel();
}

/** Boshqa tablarga: «men chiqdim». Yuboruvchining o'zi qabul qilmaydi (BroadcastChannel xususiyati). */
export function broadcastLogout(): void {
  try {
    getChannel()?.postMessage({ type: 'logout' } satisfies AuthBroadcastMessage);
  } catch (e) {
    // Kanal yopilgan bo'lsa ham mahalliy chiqish to'xtamasin.
    console.error('[auth] broadcast yuborilmadi', e);
  }
}

/** Boshqa tabdan kelgan `logout` ni tinglash. */
export function listenAuthBroadcast(handler: (msg: AuthBroadcastMessage) => void): () => void {
  handlers.add(handler);
  getChannel();
  return () => handlers.delete(handler);
}

/** Test muhiti (resetAppState): kanal testlar orasida yopiladi — keyingi chaqiruvda qayta ochiladi. */
export function resetForTests(): void {
  channel?.removeEventListener('message', dispatch);
  channel = null;
}
