import { useSyncExternalStore, type ComponentType } from 'react';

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

/** Testlar uchun. */
export function resetForTests(): void {
  component = null;
  emit();
}
