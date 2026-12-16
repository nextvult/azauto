import type { Segment } from '@azauto/shared';
import { getCurrentSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { hasPermissionNow } from '@/auth/usePermission';
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import {
  applyConversationRemoved,
  applyConversationUpdate,
  applyMessageCreated,
  type Viewer,
} from './list/cache';
import { conversationKeys } from './keys';
import { presenceStore } from './presence/store';
import type { Conversation, Message, Presence } from './types';

// F.6.2 jadvali: `message.created`, `conversation.updated/removed`, `presence.changed`.
// Ro'yxat keshi arzon va aniq holatda to'g'ridan-to'g'ri yoziladi (qator tepaga ko'chadi); aniqlab
// bo'lmaydigan ro'yxatlar (qidiruv) va sonlar bekor qilinadi. `main` sessiya `connectSocket` oldidan
// `registerConversationsRealtime()` ni chaqiradi.

/** F.5.4 / 2.5.4: sonlarni qayta olish `conversation.updated` dan 2 s keyin. */
export const COUNTS_REFETCH_DELAY_MS = 2000;

function viewer(): Viewer {
  return {
    userId: useAuthStore.getState().user?.id ?? null,
    canReadAll: hasPermissionNow('clients.readAll'),
  };
}

/** Joriy segment (admin tanlagani, boshqalarda `user.segment`) — komponentdan tashqarida. */
export function currentSegment(): Segment {
  return getCurrentSegment() ?? useAuthStore.getState().user?.segment ?? 'RETAIL';
}

// --- `conversation.removed` → ochiq suhbatni yo'naltirish (komponent obuna bo'ladi) ---

export type ConversationRemoval = { clientId: string; mergedInto?: string };
const removalListeners = new Set<(r: ConversationRemoval) => void>();

/** Suhbat olib tashlanganda (savat, birlashtirish) chaqiriladi. `ConversationsPage` shu orqali yo'naltiradi. */
export function onConversationRemoved(cb: (r: ConversationRemoval) => void): () => void {
  removalListeners.add(cb);
  return () => removalListeners.delete(cb);
}

// --- Sonlarni kechiktirib qayta olish (2 s, har segment uchun alohida) ---

const countsTimers = new Map<Segment, ReturnType<typeof setTimeout>>();

function scheduleCounts(ctx: RealtimeContext, segment: Segment): void {
  if (countsTimers.has(segment)) return;
  countsTimers.set(
    segment,
    setTimeout(() => {
      countsTimers.delete(segment);
      void ctx.queryClient.invalidateQueries({ queryKey: conversationKeys.counts(segment) });
      // Menyudagi «Suhbatlar» sanog'i (`conversationsUnread`) ham shu o'zgarishdan keyin eskiradi.
      void ctx.queryClient.invalidateQueries({ queryKey: conversationKeys.navBadges });
    }, COUNTS_REFETCH_DELAY_MS),
  );
}

function clearCountsTimers(): void {
  for (const t of countsTimers.values()) clearTimeout(t);
  countsTimers.clear();
}

type DetailCache = { conversation?: Conversation } & Record<string, unknown>;

/** Ochiq chat (`detail`) dagi suhbat qatori yangilanadi; mas'ul/murojaat o'zgargan bo'lsa to'liq qayta olinadi. */
function patchDetail(ctx: RealtimeContext, row: Conversation): void {
  const key = conversationKeys.detail(row.clientId);
  const cached = ctx.queryClient.getQueryData<DetailCache>(key);
  if (!cached) return;
  const prev = cached.conversation;
  ctx.queryClient.setQueryData<DetailCache>(key, {
    ...cached,
    conversation: { ...prev, ...row },
  });
  if (
    prev &&
    (prev.ownerId !== row.ownerId ||
      prev.activeDealStatus !== row.activeDealStatus ||
      prev.activeDealId !== row.activeDealId)
  ) {
    // `owner`, `activeDeal`, `compose` yangilanishi kerak; xabarlar keshiga (bola key) tegilmaydi.
    void ctx.queryClient.invalidateQueries({ queryKey: key, exact: true });
  }
}

/** Birlashtirilgan/savatga tushgan suhbat keshi eskirgan deb belgilanadi (so'rov ketmaydi). */
function markDetailStale(ctx: RealtimeContext, clientId: string): void {
  void ctx.queryClient.invalidateQueries({
    queryKey: conversationKeys.detail(clientId),
    refetchType: 'none',
  });
}

export function registerConversationsRealtime(): () => void {
  const off = registerRealtimeHandlers({
    'conversation.updated': (payload, ctx) => {
      const row = payload as unknown as Conversation;
      const { unknown } = applyConversationUpdate(ctx.queryClient, row.segment, row, viewer());
      for (const key of unknown) ctx.invalidate(key);
      patchDetail(ctx, row);
      if (row.segment === currentSegment()) scheduleCounts(ctx, row.segment);
    },
    'conversation.removed': ({ clientId, mergedInto }, ctx) => {
      applyConversationRemoved(ctx.queryClient, clientId);
      markDetailStale(ctx, clientId);
      const segment = currentSegment();
      scheduleCounts(ctx, segment);
      if (mergedInto) ctx.invalidate(conversationKeys.lists(segment));
      for (const cb of [...removalListeners])
        cb({ clientId, ...(mergedInto ? { mergedInto } : {}) });
    },
    'message.created': (payload, ctx) => {
      const msg = payload as unknown as Message;
      applyMessageCreated(ctx.queryClient, currentSegment(), msg, viewer());
    },
    'presence.changed': ({ clientId, viewers, typers }) => {
      presenceStore.set(clientId, { viewers, typers } as unknown as Presence);
    },
  });
  return () => {
    off();
    clearCountsTimers();
  };
}

export function resetForTests(): void {
  clearCountsTimers();
  removalListeners.clear();
}
