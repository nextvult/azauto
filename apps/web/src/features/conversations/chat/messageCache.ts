import { MESSAGE_STATUS_RANK, type MessageStatus } from '@azauto/shared';
import type { InfiniteData } from '@tanstack/react-query';
import type { Message } from '../types';
import type { ChatMessage, LocalState, MessagesPage } from './types';

// Xabarlar keshi ustidagi sof amallar (F.6.2, F.5.5). Kesh shakli: `pages[0]` — eng yangi sahifa,
// keyingilari eskiroq (`before` kursori bilan). Har sahifa `items` i vaqt bo'yicha o'sish tartibida.
// Hamma amal idempotent (F.6.2.2): bir xabar ikki marta kelsa ham ro'yxatda bitta bo'ladi.

export type MessagesData = InfiniteData<MessagesPage, string | undefined>;

/** Ekrandagi tartib: eskidan yangiga, `id` takrorsiz. */
export function flattenMessages(data: MessagesData | undefined): ChatMessage[] {
  if (!data) return [];
  const seen = new Set<string>();
  const out: ChatMessage[] = [];
  for (let i = data.pages.length - 1; i >= 0; i--) {
    for (const m of data.pages[i]!.items) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      out.push(m);
    }
  }
  return out;
}

function mapPages(
  data: MessagesData,
  fn: (items: ChatMessage[], index: number) => ChatMessage[],
): MessagesData {
  let changed = false;
  const pages = data.pages.map((p, i) => {
    const items = fn(p.items, i);
    if (items === p.items) return p;
    changed = true;
    return { ...p, items };
  });
  return changed ? { ...data, pages } : data;
}

export function findMessage(data: MessagesData | undefined, id: string): ChatMessage | undefined {
  if (!data) return undefined;
  for (const p of data.pages) {
    const m = p.items.find((x) => x.id === id);
    if (m) return m;
  }
  return undefined;
}

const isAfter = (a: ChatMessage, b: ChatMessage) =>
  a.occurredAt > b.occurredAt || (a.occurredAt === b.occurredAt && a.id > b.id);

/**
 * Server xabarlarini qo'shish: `id` bor bo'lsa joyida almashtiriladi, yo'q bo'lsa eng yangi sahifaga
 * vaqt tartibida qo'yiladi. Optimistic (`local`) xabarlar doim oxirida qoladi.
 */
export function upsertMessages(
  data: MessagesData | undefined,
  messages: readonly Message[],
): MessagesData | undefined {
  if (!data || !messages.length) return data;
  let next = data;
  for (const msg of messages) {
    if (findMessage(next, msg.id)) {
      next = mapPages(next, (items) =>
        items.some((x) => x.id === msg.id)
          ? items.map((x) => (x.id === msg.id ? mergeMessage(x, msg) : x))
          : items,
      );
      continue;
    }
    next = mapPages(next, (items, i) => {
      if (i !== 0) return items;
      const out = [...items];
      let at = out.length;
      while (at > 0) {
        const prev = out[at - 1]!;
        if (!prev.local && !isAfter(prev, msg)) break;
        at--;
      }
      out.splice(at, 0, { ...msg });
      return out;
    });
  }
  return next;
}

/** Optimistic xabar: eng yangi sahifa oxiriga (F.5.5). */
export function addOptimistic(
  data: MessagesData | undefined,
  msg: ChatMessage,
): MessagesData | undefined {
  if (!data) return data;
  return mapPages(data, (items, i) => (i === 0 ? [...items, msg] : items));
}

const localOf = (m: ChatMessage, clientMessageId: string) =>
  m.local?.clientMessageId === clientMessageId;

export function removeOptimistic(
  data: MessagesData | undefined,
  clientMessageId: string,
): MessagesData | undefined {
  if (!data) return data;
  return mapPages(data, (items) =>
    items.some((m) => localOf(m, clientMessageId))
      ? items.filter((m) => !localOf(m, clientMessageId))
      : items,
  );
}

export function patchOptimistic(
  data: MessagesData | undefined,
  clientMessageId: string,
  patch: Partial<Pick<LocalState, 'status' | 'error' | 'body'>>,
): MessagesData | undefined {
  if (!data) return data;
  return mapPages(data, (items) =>
    items.some((m) => localOf(m, clientMessageId))
      ? items.map((m) =>
          localOf(m, clientMessageId) && m.local ? { ...m, local: { ...m.local, ...patch } } : m,
        )
      : items,
  );
}

/** Server javobi keldi: optimistic xabar server xabar(lar)i bilan almashtiriladi. */
export function resolveOptimistic(
  data: MessagesData | undefined,
  clientMessageId: string,
  messages: readonly Message[],
): MessagesData | undefined {
  return upsertMessages(removeOptimistic(data, clientMessageId), messages);
}

const rankOf = (s: MessageStatus | null | undefined) =>
  s && s !== 'FAILED' ? MESSAGE_STATUS_RANK[s] : -1;

/**
 * Bir xabarning ikki nusxasi (POST javobi va socket): yangisi ustun, lekin socket nusxasida
 * imzolangan havola yo'q (TZ 2-modul qaror 26) — mavjud havola saqlanadi; holat orqaga qaytmaydi.
 */
function mergeMessage(old: ChatMessage, incoming: Message): ChatMessage {
  const out: ChatMessage = { ...incoming };
  if (incoming.file && old.file && incoming.file.id === old.file.id && !incoming.file.url) {
    out.file = { ...incoming.file, url: old.file.url, previewUrl: old.file.previewUrl };
  }
  const backwards =
    incoming.status !== 'FAILED' &&
    old.status !== 'FAILED' &&
    rankOf(incoming.status) < rankOf(old.status);
  if (backwards) out.status = old.status;
  return out;
}

/**
 * `message.updated` (2.17.2): `changes` qo'llanadi. Holat faqat oldinga (2.3.5): `READ` dan keyin
 * kechikkan `DELIVERED` e'tiborsiz. `file` qisman keladi — mavjud fayl bilan birlashtiriladi.
 */
export function patchMessage(
  data: MessagesData | undefined,
  id: string,
  changes: Record<string, unknown>,
): MessagesData | undefined {
  if (!data || !findMessage(data, id)) return data;
  return mapPages(data, (items) =>
    items.some((m) => m.id === id)
      ? items.map((m) => (m.id === id ? applyChanges(m, changes) : m))
      : items,
  );
}

function applyChanges(m: ChatMessage, changes: Record<string, unknown>): ChatMessage {
  const next: Record<string, unknown> = { ...m };
  for (const [k, v] of Object.entries(changes)) {
    if (k === 'status') {
      const s = v as MessageStatus;
      const backwards = s !== 'FAILED' && m.status !== 'FAILED' && rankOf(s) < rankOf(m.status);
      if (!backwards) next.status = s;
    } else if (k === 'file') {
      next.file = v && m.file ? { ...m.file, ...v } : (v ?? null);
    } else {
      next[k] = v;
    }
  }
  return next as ChatMessage;
}
