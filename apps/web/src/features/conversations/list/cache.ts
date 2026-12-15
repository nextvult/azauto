import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { Segment } from '@azauto/shared';
import type { Page } from '@/lib/infinite';
import { conversationKeys } from '../keys';
import type { Conversation, InboxFilters, Message } from '../types';

// Inbox ro'yxat keshini to'g'ridan-to'g'ri yangilash (F.6.2: «faqat arzon va aniq holatda»).
// Qator tartibi serverniki: `needsReply DESC, lastMessageAt DESC, clientId DESC` (2.5.2).
// Qoidalar toza funksiyalar sifatida shu yerda (testlanadi); socket ulanishi `../realtime.ts` da.

export type ConversationPages = InfiniteData<Page<Conversation>, string | undefined>;

/** Ko'rish huquqi va «meniki» filtri uchun joriy xodim. */
export type Viewer = { userId: string | null; canReadAll: boolean };

/** Server tartibi bo'yicha taqqoslash: manfiy — `a` oldin turadi. */
export function compareConversations(a: Conversation, b: Conversation): number {
  if (a.needsReply !== b.needsReply) return a.needsReply ? -1 : 1;
  if (a.lastMessage.at !== b.lastMessage.at) return a.lastMessage.at > b.lastMessage.at ? -1 : 1;
  if (a.clientId === b.clientId) return 0;
  return a.clientId > b.clientId ? -1 : 1;
}

/** 2.5.1: operator faqat o'zi yoki mas'ulsiz suhbatni ko'radi. */
export function isVisibleTo(row: Pick<Conversation, 'ownerId'>, viewer: Viewer): boolean {
  return viewer.canReadAll || row.ownerId === null || row.ownerId === viewer.userId;
}

/**
 * Qator shu filtrga mos keladimi. `null` — keshdan aniqlab bo'lmaydi (qidiruv, yoki ★ belgisi
 * noma'lum): ro'yxat bekor qilinadi.
 */
export function matchesFilters(
  row: Conversation,
  filters: InboxFilters,
  viewer: Viewer,
): boolean | null {
  if (filters.q && filters.q.trim().length >= 2) return null;
  if (!isVisibleTo(row, viewer)) return false;
  switch (filters.filter) {
    case 'UNSORTED':
      if (!(row.activeDealStatus === 'UNSORTED' && row.ownerId === null)) return false;
      break;
    case 'NEEDS_REPLY':
      if (!row.needsReply) return false;
      break;
    case 'MINE':
      if (row.ownerId === null || row.ownerId !== viewer.userId) return false;
      break;
    case 'STARRED':
      if (row.starred === undefined) return null;
      if (!row.starred) return false;
      break;
    default:
      break;
  }
  if (viewer.canReadAll && filters.ownerId) {
    if (filters.ownerId === 'none' ? row.ownerId !== null : row.ownerId !== filters.ownerId) {
      return false;
    }
  }
  if (filters.channel && !row.channels.includes(filters.channel)) return false;
  return true;
}

export function findRow(data: ConversationPages | undefined, clientId: string) {
  for (const page of data?.pages ?? []) {
    const row = page.items.find((r) => r.clientId === clientId);
    if (row) return row;
  }
  return undefined;
}

function withoutRow(data: ConversationPages, clientId: string): ConversationPages {
  return {
    ...data,
    pages: data.pages.map((p) =>
      p.items.some((r) => r.clientId === clientId)
        ? { ...p, items: p.items.filter((r) => r.clientId !== clientId) }
        : p,
    ),
  };
}

/** Qatorni keshdan olib tashlaydi (yo'q bo'lsa o'sha obyektning o'zi qaytadi). */
export function removeRow(data: ConversationPages, clientId: string): ConversationPages {
  return findRow(data, clientId) ? withoutRow(data, clientId) : data;
}

/**
 * Qatorni tartib bo'yicha joyiga qo'yadi (avval eski joyidan olinadi). Yuklangan sahifalardan
 * keyin turadigan qator (hali yuklanmagan qism) tashlanadi: u pastga aylantirilganda keladi.
 */
export function upsertRow(data: ConversationPages, row: Conversation): ConversationPages {
  const base = withoutRow(data, row.clientId);
  const pages = base.pages;
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]!;
    const last = page.items.at(-1);
    const isLastPage = i === pages.length - 1;
    // Sahifa bo'sh yoki qator uning oxirgisidan oldin turadi (yoki so'nggi sahifa — qoldiq).
    if (last && compareConversations(row, last) > 0 && !(isLastPage && page.nextCursor === null)) {
      continue;
    }
    const at = page.items.findIndex((r) => compareConversations(row, r) < 0);
    const items = [...page.items];
    items.splice(at === -1 ? items.length : at, 0, row);
    const next = pages.slice();
    next[i] = { ...page, items };
    return { ...base, pages: next };
  }
  return base;
}

/** Socket payloadi keshdagi qatorga: `starred` va `presence` payloadda yo'q, shuning uchun saqlanadi. */
export function mergeRow(existing: Conversation | undefined, incoming: Conversation): Conversation {
  const { previousOwnerId: _drop, ...row } = incoming as Conversation & {
    previousOwnerId?: unknown;
  };
  return {
    ...row,
    ...(row.starred === undefined && existing?.starred !== undefined
      ? { starred: existing.starred }
      : {}),
    ...(existing?.presence && !row.presence ? { presence: existing.presence } : {}),
  };
}

type CachedList = { key: readonly unknown[]; filters: InboxFilters; data: ConversationPages };

/** Segmentning hamma kesh ro'yxatlari (`conversationKeys.lists`) va ularning filtrlari. */
export function cachedLists(qc: QueryClient, segment: Segment): CachedList[] {
  return qc
    .getQueriesData<ConversationPages>({ queryKey: conversationKeys.lists(segment) })
    .flatMap(([key, data]) => (data ? [{ key, filters: key[3] ?? {}, data }] : []));
}

/**
 * `conversation.updated`: qator har ro'yxatda mos filtr bo'yicha qo'shiladi, ko'chiriladi yoki
 * olib tashlanadi. Aniqlab bo'lmaydigan ro'yxatlar (`q`, noma'lum ★) qaytariladi: ularni chaqiruvchi
 * bekor qiladi.
 */
export function applyConversationUpdate(
  qc: QueryClient,
  segment: Segment,
  incoming: Conversation,
  viewer: Viewer,
): { unknown: Array<readonly unknown[]> } {
  const unknown: Array<readonly unknown[]> = [];
  for (const list of cachedLists(qc, segment)) {
    const existing = findRow(list.data, incoming.clientId);
    const row = mergeRow(existing, incoming);
    const match = matchesFilters(row, list.filters, viewer);
    if (match === null) {
      unknown.push(list.key);
      continue;
    }
    const next = match ? upsertRow(list.data, row) : removeRow(list.data, row.clientId);
    if (next !== list.data) qc.setQueryData(list.key, next);
  }
  return { unknown };
}

/** `conversation.removed`: hamma segmentning hamma ro'yxatidan olib tashlanadi. */
export function applyConversationRemoved(qc: QueryClient, clientId: string): void {
  for (const [key, data] of qc.getQueriesData<ConversationPages>({
    queryKey: conversationKeys.root,
  })) {
    if (key[2] !== 'list' || !data) continue;
    const next = removeRow(data, clientId);
    if (next !== data) qc.setQueryData(key, next);
  }
}

const PREVIEW_MAX = 120;

/** `message.created`: faqat `IN`/`OUT` xabar oxirgi xabarni o'zgartiradi (2.4.4); eski xabar bosmaydi. */
export function withLastMessage(row: Conversation, msg: Message): Conversation | null {
  if (msg.direction !== 'IN' && msg.direction !== 'OUT') return null;
  if (msg.occurredAt < row.lastMessage.at) return null;
  const preview = msg.text ? msg.text.slice(0, PREVIEW_MAX) : null;
  return {
    ...row,
    channel: msg.channel ?? row.channel,
    channels:
      msg.channel && !row.channels.includes(msg.channel)
        ? [...row.channels, msg.channel]
        : row.channels,
    lastMessage: {
      id: msg.id,
      type: msg.type,
      preview,
      direction: msg.direction,
      authorType: msg.authorType,
      channel: msg.channel,
      status: msg.status,
      at: msg.occurredAt,
    },
    ...(msg.direction === 'IN'
      ? {
          lastInboundAt: msg.occurredAt,
          lastInboundPreview: preview,
          lastInboundChannel: msg.channel,
        }
      : {}),
  };
}

/** `message.created`: keshdagi qator oxirgi xabar bilan yangilanadi va tepaga ko'tariladi. */
export function applyMessageCreated(
  qc: QueryClient,
  segment: Segment,
  msg: Message,
  viewer: Viewer,
): void {
  for (const list of cachedLists(qc, segment)) {
    const existing = findRow(list.data, msg.clientId);
    if (!existing) continue;
    const row = withLastMessage(existing, msg);
    if (!row) continue;
    const match = matchesFilters(row, list.filters, viewer);
    const next = match === false ? removeRow(list.data, row.clientId) : upsertRow(list.data, row);
    if (next !== list.data) qc.setQueryData(list.key, next);
  }
}

/** `{ items }` sahifalar ichidagi takroriy `clientId` ni olib tashlab tekislaydi (F.5.4). */
export function flattenConversations(data: ConversationPages | undefined): Conversation[] {
  if (!data) return [];
  const seen = new Set<string>();
  const out: Conversation[] = [];
  for (const page of data.pages) {
    for (const row of page.items) {
      if (seen.has(row.clientId)) continue;
      seen.add(row.clientId);
      out.push(row);
    }
  }
  return out;
}
