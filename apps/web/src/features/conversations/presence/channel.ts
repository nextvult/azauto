import { getSocket } from '@/realtime/socket';
import { presenceStore } from './store';
import type { Presence } from '../types';

// F.6.3 / 2.14.1: suhbat xonasiga qo'shilish, davriy `presence.ping`, yozish belgisi.
// Bir suhbatni bir nechta komponent ochishi mumkin (chat + mijoz kartasi): qo'shilish/chiqish
// sanoq bilan (birinchisi `join`, oxirgisi `leave`). Ping taymeri faqat ochiq suhbat bor paytda ishlaydi.

/** 2.14.1: chat ochiq turganda har 20 s. */
export const PING_INTERVAL_MS = 20_000;
/** 2.14.1: yozish davom etsa ko'pi bilan har 3 s da `typing: true`. */
export const TYPING_THROTTLE_MS = 3_000;
/** 2.14.1: yozish to'xtagach 5 s jimlikdan keyin `typing: false`. */
export const TYPING_IDLE_MS = 5_000;
/** `expiresAt` o'tgach snapshot'ni qayta olish orasidagi eng kam vaqt (soat farqida sikl bo'lmasin). */
export const REFRESH_MIN_MS = 5_000;

type Ack = (res: unknown) => void;
type Emitter = {
  connected: boolean;
  emit(event: string, payload?: unknown, ack?: Ack): unknown;
  on(event: string, fn: () => void): unknown;
  off(event: string, fn: () => void): unknown;
};

function current(): Emitter | null {
  return getSocket() as unknown as Emitter | null;
}

/** Faqat ulangan socket: uzilgan socket'ga yozilgan hodisa qayta ulanganda eskirgan holda ketadi. */
function connected(): Emitter | null {
  const s = current();
  return s?.connected ? s : null;
}

const refs = new Map<string, number>();
const lastRefresh = new Map<string, number>();
let pingTimer: ReturnType<typeof setInterval> | null = null;
let bound: Emitter | null = null;

/**
 * Server qayta ulanganda xonalarni yo'qotadi (A.9): ochiq suhbatlar qayta qo'shiladi. Komponent
 * `connected` holatini kuzatib ham qo'shiladi, lekin tez qayta ulanishda (bitta render ichida)
 * holat o'zgarmaydi, shuning uchun `connect` hodisasiga to'g'ridan-to'g'ri ham ulanamiz.
 */
function onConnect(): void {
  const s = connected();
  if (!s) return;
  for (const clientId of refs.keys()) s.emit('conversation.join', { clientId }, joinAck(clientId));
}

/**
 * Sahifa tark etilsa (URL yozildi, yangilandi, boshqa saytga o'tildi) brauzer uni orqaga/oldinga
 * keshida (bfcache) ochiq socket bilan saqlab qolishi mumkin: server `disconnect` ni ko'rmaydi va
 * boshqa xodimlarda «… ham shu mijozni ochgan» 45 s gacha qoladi (jonli sinov). Shuning uchun
 * `pagehide` da chiqamiz, keshdan qaytganda (`pageshow`, `persisted`) qayta qo'shilamiz.
 */
function onPageHide(): void {
  const s = connected();
  if (!s) return;
  for (const clientId of refs.keys()) s.emit('conversation.leave', { clientId });
}

/** Keshdan qaytgandan keyin qayta qo'shilish kechiktiriladi: brauzer keshdagi socketni shu paytda
 * uzishi mumkin — o'lik socket orqali yuborilgan `join` serverda 45 s lik «ochgan» izini qoldirardi. */
export const PAGESHOW_REJOIN_MS = 1_500;
let pageShowTimer: ReturnType<typeof setTimeout> | null = null;

function onPageShow(e: PageTransitionEvent): void {
  if (!e.persisted) return;
  if (pageShowTimer) clearTimeout(pageShowTimer);
  pageShowTimer = setTimeout(() => {
    pageShowTimer = null;
    onConnect();
  }, PAGESHOW_REJOIN_MS);
}

function bind(): void {
  const s = current();
  if (bound === s) return;
  bound?.off('connect', onConnect);
  bound = s;
  bound?.on('connect', onConnect);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
}

function unbind(): void {
  bound?.off('connect', onConnect);
  bound = null;
  window.removeEventListener('pagehide', onPageHide);
  window.removeEventListener('pageshow', onPageShow);
  if (pageShowTimer) clearTimeout(pageShowTimer);
  pageShowTimer = null;
}

function joinAck(clientId: string): Ack {
  return (res) => {
    const r = res as { ok?: boolean; presence?: Presence } | null;
    if (r?.ok && r.presence) presenceStore.set(clientId, r.presence);
  };
}

function ping(): void {
  const s = connected();
  if (!s) return;
  for (const clientId of refs.keys()) s.emit('presence.ping', { clientId });
}

/** Suhbat ochildi. Qaytgan funksiya — yopilganda chaqiriladi. */
export function joinConversation(clientId: string): () => void {
  const n = refs.get(clientId) ?? 0;
  refs.set(clientId, n + 1);
  if (n === 0) connected()?.emit('conversation.join', { clientId }, joinAck(clientId));
  pingTimer ??= setInterval(ping, PING_INTERVAL_MS);
  bind();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (refs.get(clientId) ?? 1) - 1;
    if (left > 0) {
      refs.set(clientId, left);
      return;
    }
    refs.delete(clientId);
    lastRefresh.delete(clientId);
    connected()?.emit('conversation.leave', { clientId });
    if (refs.size === 0) {
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = null;
      unbind();
    }
  };
}

/**
 * Snapshot'ni qayta olish: server `presence.changed` ni faqat a'zolar to'plami o'zgarganda yuboradi,
 * `presence.ping` esa `expiresAt` ni uzaytiradi, lekin hodisa chiqmaydi. Yozuv muddati o'tganda
 * qayta `join` (idempotent) ack'da yangi muddatlarni qaytaradi.
 */
export function refreshPresence(clientId: string, at: number): void {
  if (!refs.has(clientId)) return;
  const last = lastRefresh.get(clientId);
  if (last !== undefined && at - last < REFRESH_MIN_MS) return;
  lastRefresh.set(clientId, at);
  connected()?.emit('conversation.join', { clientId }, joinAck(clientId));
}

export function sendTyping(clientId: string, typing: boolean): void {
  connected()?.emit('presence.typing', { clientId, typing });
}

export function resetForTests(): void {
  refs.clear();
  lastRefresh.clear();
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = null;
  unbind();
}
