import type { Segment } from '@azauto/shared';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import type { ApiError } from '@/api/errors';
import { userKeys } from '@/api/keys';
import { useAuthStore } from '@/auth/authStore';
import { conversationKeys } from '../keys';
import type { Message } from '../types';
import * as chatApi from './api';
import { chatKeys } from './keys';
import {
  addOptimistic,
  flattenMessages,
  patchOptimistic,
  removeOptimistic,
  resolveOptimistic,
  upsertMessages,
  type MessagesData,
} from './messageCache';
import { beginSend, endSend } from './pending';
import type {
  ChatMessage,
  ConversationDetail,
  DraftDto,
  MessagesPage,
  SendBody,
  UploadedFile,
} from './types';

/** F.5.1: mijoz kartasi kabi — 30 s; jonli o'zgarish socket orqali. */
const DETAIL_STALE_MS = 30_000;

export function useConversationDetail(clientId: string) {
  return useQuery<ConversationDetail, ApiError>({
    queryKey: conversationKeys.detail(clientId),
    queryFn: ({ signal }) => chatApi.getConversationDetail(clientId, signal),
    staleTime: DETAIL_STALE_MS,
  });
}

/** Faqat suhbat ma'lumoti (xabarlar emas): `messages` key'i `detail` prefiksi ostida. */
export function invalidateDetail(qc: QueryClient, clientId: string) {
  return qc.invalidateQueries({ queryKey: conversationKeys.detail(clientId), exact: true });
}

/**
 * Tarix (2.6.2, F.5.4): teskari kursor — `pages[0]` eng yangi, keyingi sahifa `before = prevCursor`.
 * - `gcTime: 0`: chat yopilganda kesh tashlanadi. Xonaga (`conv:{id}`) a'zo bo'lmagan paytda
 *   kelgan xabarlar o'tkazib yuborilgan bo'ladi, shuning uchun qayta ochilganda yangidan olinadi.
 * - Fokusga qaytganda qayta so'ralmaydi: jonli yangilanish socket orqali (F.6.2); qayta ulanishda
 *   F.6.1 faol query'larni o'zi bekor qiladi.
 * - Qayta olishda optimistic (hali server javobi kelmagan) xabarlar yo'qolmasligi uchun eng yangi
 *   sahifa oxiriga qaytariladi.
 */
export function useMessages(clientId: string) {
  const qc = useQueryClient();
  return useInfiniteQuery<
    MessagesPage,
    ApiError,
    MessagesData,
    ReturnType<typeof conversationKeys.messages>,
    string | undefined
  >({
    queryKey: conversationKeys.messages(clientId),
    queryFn: async ({ pageParam, signal }) => {
      const page = await chatApi.listMessages(clientId, { before: pageParam }, signal);
      if (pageParam !== undefined) return page;
      const locals = flattenMessages(
        qc.getQueryData<MessagesData>(conversationKeys.messages(clientId)),
      ).filter((m) => m.local);
      return locals.length ? { ...page, items: [...page.items, ...locals] } : page;
    },
    initialPageParam: undefined,
    getNextPageParam: (last) => last.prevCursor ?? undefined,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

/** Keshni xavfsiz o'zgartirish (ro'yxat yuklanmagan bo'lsa hech narsa qilinmaydi). */
export function updateMessages(
  qc: QueryClient,
  clientId: string,
  fn: (d: MessagesData | undefined) => MessagesData | undefined,
) {
  qc.setQueryData<MessagesData>(conversationKeys.messages(clientId), (d) => fn(d));
}

export type SendVars = { body: SendBody; optimistic: ChatMessage };

/**
 * Yuborish (2.7.1, F.5.5): optimistic — darhol ro'yxatda «yuborilmoqda». Xato turiga qarab qaror
 * chaqiruvchida (oyna, matnni qaytarish); bu yerda faqat kesh.
 */
export function useSendMessage(clientId: string) {
  const qc = useQueryClient();
  return useMutation<{ messages: Message[] }, ApiError, SendVars>({
    mutationFn: ({ body }) => chatApi.sendMessage(clientId, body),
    meta: { silent: true },
    onMutate: ({ body, optimistic }) => {
      beginSend(clientId);
      updateMessages(qc, clientId, (d) => {
        const exists = flattenMessages(d).some(
          (m) => m.local?.clientMessageId === body.clientMessageId,
        );
        return exists
          ? patchOptimistic(d, body.clientMessageId, { status: 'sending', body })
          : addOptimistic(d, optimistic);
      });
    },
    onSuccess: (res, { body }) => {
      updateMessages(qc, clientId, (d) => resolveOptimistic(d, body.clientMessageId, res.messages));
    },
    onSettled: () => {
      const held = endSend(clientId);
      if (held.length) updateMessages(qc, clientId, (d) => upsertMessages(d, held));
    },
  });
}

/** Optimistic xabarni xato holatiga o'tkazish yoki olib tashlash (chaqiruvchi hal qiladi). */
export function failOptimistic(qc: QueryClient, clientId: string, cmid: string, error: string) {
  updateMessages(qc, clientId, (d) => patchOptimistic(d, cmid, { status: 'failed', error }));
}
export function dropOptimistic(qc: QueryClient, clientId: string, cmid: string) {
  updateMessages(qc, clientId, (d) => removeOptimistic(d, cmid));
}

/** `FAILED` server xabarini qayta yuborish (2.7.6). */
export function useResendMessage(clientId: string) {
  const qc = useQueryClient();
  return useMutation<
    Message,
    ApiError,
    { messageId: string; interventionReason?: { code: string; comment?: string } }
  >({
    mutationFn: ({ messageId, interventionReason }) =>
      chatApi.resendMessage(messageId, interventionReason),
    meta: { silent: true },
    onSuccess: (m) => updateMessages(qc, clientId, (d) => upsertMessages(d, [m])),
  });
}

export function useForwardMessage() {
  return useMutation<
    { messages: Message[] },
    ApiError,
    { messageId: string; body: chatApi.ForwardBody }
  >({
    mutationFn: ({ messageId, body }) => chatApi.forwardMessage(messageId, body),
    meta: { silent: true },
  });
}

/** 2.5.5: xatosi foydalanuvchiga ko'rsatilmaydi (fon amali). */
export function useMarkRead(clientId: string) {
  return useMutation<void, ApiError, void>({
    mutationFn: () => chatApi.markRead(clientId),
    meta: { silent: true },
  });
}

export function useMarkUnread(clientId: string, segment: Segment) {
  const qc = useQueryClient();
  return useMutation<void, ApiError, void>({
    mutationFn: () => chatApi.markUnread(clientId),
    meta: { silent: true },
    onSettled: () => qc.invalidateQueries({ queryKey: conversationKeys.all(segment) }),
  });
}

export function useUploadFile(clientId: string) {
  return useMutation<UploadedFile, ApiError, File>({
    mutationFn: (file) => chatApi.uploadFile(clientId, file),
    meta: { silent: true },
  });
}

/** Tayyor javoblar (2.12.3): ro'yxat kichik, frontend o'zi filtrlaydi. */
export function useQuickReplies(segment: Segment, enabled: boolean) {
  return useQuery({
    queryKey: conversationKeys.quickReplies(segment),
    queryFn: ({ signal }) => chatApi.listQuickReplies(signal),
    select: (r) => r.items,
    staleTime: 5 * 60_000,
    enabled,
  });
}

export function useRenderQuickReply(clientId: string) {
  return useMutation({
    mutationFn: (templateId: string) => chatApi.renderQuickReply(templateId, clientId),
    meta: { silent: true },
  });
}

/** `@mention` (2.9.3): faol xodimlar, `users.readBasic`. F.5.1: 60 s. */
export function useStaffBasic(enabled: boolean) {
  return useQuery({
    queryKey: userKeys.list({ isActive: true, limit: 100 }),
    queryFn: ({ signal }) => chatApi.listStaffBasic(signal),
    select: (r) => r.items,
    staleTime: 60_000,
    enabled,
  });
}

export function useClientSearch(segment: Segment, q: string) {
  return useQuery({
    queryKey: chatKeys.forwardSearch(segment, q),
    queryFn: ({ signal }) => chatApi.searchClients(q, signal),
    select: (r) => r.items,
    enabled: q.length >= 2,
  });
}

export function useForwardTarget(clientId: string | null) {
  return useQuery<ConversationDetail, ApiError>({
    queryKey: conversationKeys.detail(clientId ?? ''),
    queryFn: ({ signal }) => chatApi.getConversationDetail(clientId!, signal),
    enabled: !!clientId,
    staleTime: DETAIL_STALE_MS,
  });
}

/** «Qabul qilish» — optimistic emas (poyga, F.5.5). */
export function useAcceptDeal(clientId: string, segment: Segment) {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, string>({
    mutationFn: (dealId) => chatApi.acceptDeal(dealId),
    meta: { silent: true },
    onSettled: () => {
      void invalidateDetail(qc, clientId);
      void qc.invalidateQueries({ queryKey: conversationKeys.all(segment) });
    },
  });
}

export function useAssignClient(clientId: string, segment: Segment) {
  const qc = useQueryClient();
  return useMutation<{ updated: number }, ApiError, { ownerId: string | null; reason: string }>({
    mutationFn: ({ ownerId, reason }) => chatApi.assignClient(clientId, ownerId, reason),
    meta: { silent: true },
    onSettled: () => {
      void invalidateDetail(qc, clientId);
      void qc.invalidateQueries({ queryKey: conversationKeys.all(segment) });
    },
  });
}

/** Sabab berildi — bugun qayta so'ralmaydi (2.8.2). */
export function markReasonGiven(qc: QueryClient, clientId: string) {
  qc.setQueryData<ConversationDetail>(conversationKeys.detail(clientId), (d) =>
    d ? { ...d, compose: { ...d.compose, reason: { ...d.compose.reason, givenToday: true } } } : d,
  );
}

/** 2.13.2: yozish to'xtagandan 1 s keyin `PUT …/draft`. */
export const DRAFT_DEBOUNCE_MS = 1_000;

/**
 * Qoralamani serverga saqlash (2.13): `schedule` — 1 s debounce, `cancel` — yuborilgach (server
 * qoralamani o'zi o'chiradi). Suhbat almashsa yoki chat yopilsa kutayotgan qoralama `keepalive`
 * bilan darhol yuboriladi — boshqa suhbatga o'tib qaytganda yo'qolmaydi.
 */
export function useDraftSaver(clientId: string) {
  const pending = useRef<DraftDto | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(
    (keepalive: boolean) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const d = pending.current;
      pending.current = null;
      // Sessiya tugagan bo'lsa (chiqish → chat yopildi) yuborilmaydi: tokensiz so'rov 401 va
      // ortiqcha refresh urinishi bo'lardi, matn esa chiqib ketgan xodimniki (T5).
      if (d && useAuthStore.getState().status === 'authenticated')
        chatApi.putDraft(clientId, d, { keepalive }).catch(() => undefined);
    },
    [clientId],
  );

  const schedule = useCallback(
    (d: DraftDto) => {
      pending.current = d;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(false), DRAFT_DEBOUNCE_MS);
    },
    [flush],
  );

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
  }, []);

  useEffect(() => () => flush(true), [flush]);
  // F5, tab yopilishi yoki fonga o'tish (C-02): 1 s kutmasdan darhol `keepalive` bilan saqlanadi —
  // aks holda oxirgi soniyada yozilgan matn yo'qolardi. Qoralama serverda xodimga bog'langan.
  useEffect(() => {
    const onHide = () => {
      if (pending.current) flush(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHide();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flush]);
  return { schedule, cancel };
}
