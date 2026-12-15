import { api } from '@/api/client';
import type { Message, QuickRepliesResponse, RenderedQuickReply } from '../types';
import type {
  ClientSearchItem,
  ConversationDetail,
  DraftDto,
  MessagesPage,
  SendBody,
  StaffBasic,
  UploadedFile,
} from './types';

// Chat API yo'llari (2.18). Komponent `api` ni to'g'ridan-to'g'ri chaqirmaydi — faqat queries.ts orqali (F.5.3).

const conv = (clientId: string) => `/conversations/${clientId}`;

/** Bir sahifa: standart 50 (A.5.2, 2.6.2). */
export const MESSAGES_PAGE_LIMIT = 50;

export function getConversationDetail(clientId: string, signal?: AbortSignal) {
  return api.get<ConversationDetail>(conv(clientId), { signal });
}

/** Tarix: `before` — eskiroqlar (yuqoriga aylantirish), `around` — xabar atrofi. */
export function listMessages(
  clientId: string,
  q: { before?: string; around?: string; limit?: number },
  signal?: AbortSignal,
) {
  return api.get<MessagesPage>(`${conv(clientId)}/messages`, {
    query: { limit: q.limit ?? MESSAGES_PAGE_LIMIT, before: q.before, around: q.around },
    signal,
  });
}

/** 2.7.1: `clientMessageId` ham tanada, ham `Idempotency-Key` sarlavhasida (F.4.1). */
export function sendMessage(clientId: string, body: SendBody) {
  return api.post<{ messages: Message[] }>(`${conv(clientId)}/messages`, {
    body,
    idempotencyKey: body.clientMessageId,
  });
}

export function resendMessage(
  messageId: string,
  interventionReason?: { code: string; comment?: string },
) {
  return api.post<Message>(`/messages/${messageId}/resend`, {
    body: interventionReason ? { interventionReason } : {},
  });
}

export type ForwardBody = {
  toClientId: string;
  target?: SendBody['target'];
  clientMessageId: string;
  expectedOwnerId: string | null;
  interventionReason?: { code: string; comment?: string };
};

export function forwardMessage(messageId: string, body: ForwardBody) {
  return api.post<{ messages: Message[] }>(`/messages/${messageId}/forward`, {
    body,
    idempotencyKey: body.clientMessageId,
  });
}

/** 2.5.5: chat ochiq va oyna faol bo'lganda (foydalanuvchi bosmagan — avtomatik). */
export function markRead(clientId: string) {
  return api.post<void>(`${conv(clientId)}/read`, { userAction: false });
}

export function markUnread(clientId: string) {
  return api.post<void>(`${conv(clientId)}/unread`);
}

/** 2.13.2: `PUT` idempotent; bo'sh matn va faylsiz bo'lsa server qoralamani o'chiradi. */
export function putDraft(clientId: string, draft: DraftDto, opts: { keepalive?: boolean } = {}) {
  return api.put<DraftDto | undefined>(`${conv(clientId)}/draft`, {
    body: draft,
    userAction: false,
    ...(opts.keepalive ? { keepalive: true } : {}),
  });
}

/** 2.11.3: multipart, bitta `file` maydoni, ixtiyoriy `clientId`. */
export function uploadFile(clientId: string, file: File, signal?: AbortSignal) {
  const form = new FormData();
  form.append('clientId', clientId);
  form.append('file', file, file.name);
  return api.post<UploadedFile>('/files', { body: form, signal });
}

export function listQuickReplies(signal?: AbortSignal) {
  return api.get<QuickRepliesResponse>('/templates', { signal });
}

export function renderQuickReply(templateId: string, clientId: string) {
  return api.post<RenderedQuickReply>(`/templates/${templateId}/render`, { body: { clientId } });
}

/** `@mention` uchun xodimlar (`users.readBasic`). Ro'yxat kichik: bitta sahifa. */
export function listStaffBasic(signal?: AbortSignal) {
  return api.get<{ items: StaffBasic[]; nextCursor: string | null }>('/users', {
    query: { isActive: true, limit: 100 },
    signal,
  });
}

export function searchClients(q: string, signal?: AbortSignal) {
  return api.get<{ items: ClientSearchItem[] }>('/clients', { query: { q, limit: 8 }, signal });
}

/** 1.9.2: «Qabul qilish» (poyga: server hal qiladi). */
export function acceptDeal(dealId: string) {
  return api.post<unknown>(`/deals/${dealId}/accept`);
}

/** 1.9.7: mas'ulni o'zgartirish (`clients.assign`, sabab majburiy). */
export function assignClient(clientId: string, ownerId: string | null, reason: string) {
  return api.post<{ updated: number }>('/clients/assign', {
    body: { clientIds: [clientId], ownerId, reason },
  });
}
