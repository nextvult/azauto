import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '@/auth/authStore';
import { useSocketStatus } from '@/realtime/socket';
import type { Presence, PresenceEntry } from '../types';
import {
  joinConversation,
  refreshPresence,
  sendTyping,
  TYPING_IDLE_MS,
  TYPING_THROTTLE_MS,
} from './channel';
import { nowMs } from './clock';
import { EMPTY_PRESENCE, useStoredPresence } from './store';

/** Muddati o'tgan va o'zim bo'lgan yozuvlar tashlanadi (TZ qaror 27: o'zini frontend chiqaradi). */
export function activeEntries(
  entries: readonly PresenceEntry[],
  now: number,
  selfId: string | null | undefined,
): PresenceEntry[] {
  return entries.filter((e) => e.userId !== selfId && Date.parse(e.expiresAt) > now);
}

/** Keyingi tugash vaqtigacha kutadi va qayta chizadi (server tozalovchi taymer yubormaydi, 2.14.3). */
function useExpiryTick(entries: readonly PresenceEntry[]): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const now = nowMs();
    const times = entries.map((e) => Date.parse(e.expiresAt)).filter((t) => t > now);
    if (times.length === 0) return;
    const id = setTimeout(() => setTick((n) => n + 1), Math.min(...times) - now + 1);
    return () => clearTimeout(id);
  }, [entries, tick]);
  return tick;
}

/**
 * Ro'yxat qatori uchun (`join` yo'q): socket hodisasidan kelgan holat bo'lsa shu, aks holda
 * `GET /conversations` dagi boshlang'ich `presence`. O'zim va muddati o'tganlar chiqarib tashlanadi.
 */
export function useActivePresence(
  clientId: string,
  initial?: Presence,
): { viewers: PresenceEntry[]; typers: PresenceEntry[] } {
  const selfId = useAuthStore((s) => s.user?.id);
  const stored = useStoredPresence(clientId);
  const raw = stored ?? initial ?? EMPTY_PRESENCE;
  const all = useMemo(() => [...raw.viewers, ...raw.typers], [raw]);
  const tick = useExpiryTick(all);
  return useMemo(() => {
    const now = nowMs();
    void tick;
    return {
      viewers: activeEntries(raw.viewers, now, selfId),
      typers: activeEntries(raw.typers, now, selfId),
    };
  }, [raw, selfId, tick]);
}

export type UsePresenceResult = {
  /** Shu suhbatni hozir ochgan boshqa xodimlar (o'zim chiqarilgan). */
  viewers: PresenceEntry[];
  /** Hozir shu mijozga yozayotgan boshqa xodimlar. */
  typers: PresenceEntry[];
  /**
   * Yozish belgisi: `true` — yozilmoqda (har 3 s dan tez yuborilmaydi, 5 s jimlikdan keyin avtomatik
   * `false`); `false` — yozish tugadi (yuborildi yoki matn tozalandi).
   */
  setTyping: (typing: boolean) => void;
};

/**
 * F.6.3: suhbat ochiq turganda `conversation.join`, yopilganda `leave`, har 20 s `presence.ping`;
 * qayta ulanishda qayta `join`. `conversationId` bo'sh bo'lsa hech narsa qilmaydi.
 * Bir suhbatni bir nechta joy ochsa (chat + mijoz kartasi) sanoq bilan bitta `join`/`leave` ketadi.
 */
export function usePresence(conversationId: string | null | undefined): UsePresenceResult {
  const isConnected = useSocketStatus() === 'connected';
  const active = isConnected && !!conversationId;

  useEffect(() => {
    if (!active || !conversationId) return;
    return joinConversation(conversationId);
  }, [active, conversationId]);

  const { viewers, typers } = useActivePresence(conversationId ?? '');

  // Boshqa xodim ochiq turibdi, lekin hodisa kelmadi: muddati o'tganda snapshot'ni yangilaymiz.
  const stored = useStoredPresence(conversationId);
  const nextExpiry = useMemo(() => {
    const times = (stored?.viewers ?? []).map((e) => Date.parse(e.expiresAt));
    return times.length ? Math.min(...times) : null;
  }, [stored]);
  useEffect(() => {
    if (!active || !conversationId || nextExpiry === null) return;
    const wait = Math.max(0, nextExpiry - nowMs()) + 1;
    const id = setTimeout(() => refreshPresence(conversationId, nowMs()), wait);
    return () => clearTimeout(id);
  }, [active, conversationId, nextExpiry]);

  // Yozish belgisi.
  const typingOn = useRef(false);
  const lastSent = useRef(0);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTyping = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = null;
    if (typingOn.current && conversationId) sendTyping(conversationId, false);
    typingOn.current = false;
  }, [conversationId]);

  const setTyping = useCallback(
    (typing: boolean) => {
      if (!conversationId) return;
      if (!typing) {
        stopTyping();
        return;
      }
      const now = nowMs();
      if (!typingOn.current || now - lastSent.current >= TYPING_THROTTLE_MS) {
        sendTyping(conversationId, true);
        typingOn.current = true;
        lastSent.current = now;
      }
      if (idleTimer.current) clearTimeout(idleTimer.current);
      idleTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS);
    },
    [conversationId, stopTyping],
  );

  // Suhbat almashsa yoki komponent yopilsa «yozyapti» o'chiriladi.
  useEffect(() => stopTyping, [stopTyping]);

  return { viewers, typers, setTyping };
}
