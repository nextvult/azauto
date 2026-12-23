import { createContext, useSyncExternalStore, type ComponentType } from 'react';
import type { Message } from '../types';

// Chat sarlavhasidagi murojaat amallari joyi (manba 2.1: «Sotildi» / «Olmadi»). deals feature'i
// o'z komponentini app qatlamida ulaydi (`registerChatDealActions`, `app/featureWiring.ts`) —
// conversations deals'ni import qilmaydi (F.3.1). `ChatView` ga `dealActions` berilsa o'sha ustun.

export type ChatDealActionsProps = { dealId: string; clientId: string; clientName: string };

let component: ComponentType<ChatDealActionsProps> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of [...listeners]) l();
}

export function registerChatDealActions(c: ComponentType<ChatDealActionsProps>): () => void {
  component = c;
  emit();
  return () => {
    if (component !== c) return;
    component = null;
    emit();
  };
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const get = () => component;

export function useChatDealActions(): ComponentType<ChatDealActionsProps> | null {
  return useSyncExternalStore(subscribe, get, get);
}

// --- 9-modul ulanish nuqtalari (tz/04 2.15; tz/11 9.11, 9.12.6, 9.13) ---
// Yozish maydonidagi AI tugmalari ✨ 📝 🔎 (faqat `compose.ai.available`) va ovozli xabar/qo'ng'iroq
// ostidagi bloklar (📝 o'girish, 🤖 AI tahlil, 🎯 suhbat bahosi). 9-modul komponentlari app
// qatlamida ulanadi; ulanmagan bo'lsa hech narsa chizilmaydi.

export type ChatComposerToolsProps = {
  clientId: string;
  targetKey: string | null;
  text: string;
  onText: (text: string) => void;
};

export type ChatMessageExtraProps = { message: Message; transcriberAvailable: boolean };

function slot<P>() {
  let c: ComponentType<P> | null = null;
  const ls = new Set<() => void>();
  const notify = () => {
    for (const l of [...ls]) l();
  };
  return {
    subscribe: (cb: () => void) => {
      ls.add(cb);
      return () => ls.delete(cb);
    },
    get: () => c,
    register: (next: ComponentType<P>): (() => void) => {
      c = next;
      notify();
      return () => {
        if (c !== next) return;
        c = null;
        notify();
      };
    },
    reset: () => {
      c = null;
      notify();
    },
  };
}

const composerTools = slot<ChatComposerToolsProps>();
const messageExtra = slot<ChatMessageExtraProps>();
export const registerChatComposerTools = composerTools.register;
export const registerChatMessageExtra = messageExtra.register;

export function useChatComposerTools(): ComponentType<ChatComposerToolsProps> | null {
  return useSyncExternalStore(composerTools.subscribe, composerTools.get, composerTools.get);
}

export function useChatMessageExtra(): ComponentType<ChatMessageExtraProps> | null {
  return useSyncExternalStore(messageExtra.subscribe, messageExtra.get, messageExtra.get);
}

/** `compose.transcriber.available` xabarlar ro'yxatiga (ChatPane → MessageBubble). */
export const ChatTranscriberContext = createContext(false);

/** Testlar uchun. */
export function resetForTests(): void {
  component = null;
  emit();
  composerTools.reset();
  messageExtra.reset();
}
