import type {
  Channel,
  ComposeMode,
  FailReason,
  InboxFilter,
  MessageAuthorType,
  MessageDirection,
  MessagePurpose,
  MessageStatus,
  MessageType,
  Segment,
} from '@azauto/shared';

// Backend javob turlari (shared'da faqat so'rov sxemalari bor — docs/frontend-sorovlar.md №1).
// Manba: apps/api/src/modules/conversations/{dto,inbox.service,presence,templates.service}.ts.
// Sana maydonlari JSON'da ISO satr.

/** `presence.changed` / ro'yxat qatoridagi bitta yozuv (2.14.3). `expiresAt` o'tgach frontend yashiradi. */
export type PresenceEntry = { userId: string; name: string | null; expiresAt: string };
export type Presence = { viewers: PresenceEntry[]; typers: PresenceEntry[] };

/** Oxirgi IN/OUT xabar (2.4.2, 2.5.2). Suhbatda xabar bo'lmasa maydonlar `null`. */
export type ConversationLastMessage = {
  id: string | null;
  type: MessageType | null;
  preview: string | null;
  direction: MessageDirection | null;
  authorType: MessageAuthorType | null;
  channel: Channel | null;
  status: MessageStatus | null;
  at: string;
};

/** `GET /conversations` elementi va `conversation.updated` payloadi (dto.ts → toConversationRows). */
export type Conversation = {
  clientId: string;
  clientNumber: number | null;
  name: string | null;
  avatarUrl: string | null;
  /** Socket payloadida YO'Q (foydalanuvchiga bog'liq): keshdagi qiymat saqlanadi. */
  starred?: boolean;
  segment: Segment;
  ownerId: string | null;
  ownerName: string | null;
  activeDealId: string | null;
  activeDealStatus: 'UNSORTED' | 'OPEN' | 'SPAM' | 'WON' | 'LOST' | null;
  needsReply: boolean;
  unreadCount: number;
  lastReadAt: string | null;
  channel: Channel | null;
  channels: Channel[];
  lastMessage: ConversationLastMessage;
  lastInboundAt: string | null;
  lastInboundPreview: string | null;
  lastInboundChannel: Channel | null;
  /** Faqat `GET /conversations` javobida (2.5.2). */
  presence?: Presence;
};

/** `GET /conversations/counts` (2.5.4). */
export type ConversationCounts = { needsReply: number; unsorted: number; unread: number };

/** Inbox filtrlari (URL'dagi holat bilan bir xil; `limit`/`cursor` key'ga kirmaydi). */
export type InboxFilters = {
  filter?: InboxFilter;
  q?: string;
  /** Faqat `clients.readAll`: uuid yoki `none` (mas'ulsiz). */
  ownerId?: string;
  channel?: Channel;
};

/** `conversation.updated` payloadi: qator + `previousOwnerId` (2.17.2). */
export type ConversationUpdatedPayload = Conversation & { previousOwnerId?: string | null };

// --- Xabar DTO (dto.ts → toMessageDtos). F5-Chat ishlatadi. ---

export type MessageFile = {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: string;
  status: 'PENDING' | 'READY' | 'FAILED';
  /** Socket `message.created` ida `null` (imzolangan havola sessiyaga bog'liq, TZ qaror 26). */
  url: string | null;
  previewUrl: string | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
};

export type MessageReplyTo = {
  id: string;
  type: MessageType;
  text: string | null;
  authorType: MessageAuthorType;
};

export type MessageTranscript = {
  status: 'PENDING' | 'DONE' | 'FAILED';
  text: string | null;
  analysis: string | null;
  error: string | null;
};

export type Message = {
  id: string;
  clientId: string;
  dealId: string | null;
  direction: MessageDirection;
  type: MessageType;
  authorType: MessageAuthorType;
  author: { id: string; name: string | null } | null;
  channel: Channel | null;
  account: { id: string; name: string } | null;
  address: string | null;
  text: string | null;
  payload: Record<string, unknown>;
  clientDeleted: boolean;
  editedAt: string | null;
  file: MessageFile | null;
  replyTo: MessageReplyTo | null;
  forwardedFromId: string | null;
  mentions: string[];
  status: MessageStatus | null;
  failReason: FailReason | null;
  /** Faqat `clients.readAll` ruxsati bilan. */
  failDetail?: string | null;
  attempts: number;
  purpose: MessagePurpose | null;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  failedAt: string | null;
  occurredAt: string;
  batchId: string | null;
  starred: boolean;
  ownerAtSend: { id: string; name: string | null } | null;
  transcript: MessageTranscript | null;
  warnings: string[];
};

/** Xabar yozish rejimi (ichki izoh, admin izohi). */
export type { ComposeMode };

// --- Tayyor javoblar (`MessageTemplate`, templates.service.ts → select) ---

export type QuickReply = {
  id: string;
  /** `null` — ikkala segment. */
  segment: Segment | null;
  /** `/` siz, kichik harf. */
  command: string;
  name: string;
  textUz: string;
  textRu: string;
  /** Bo'sh — hamma kanal. */
  channels: Channel[];
  position: number;
  updatedAt: string;
  version: number;
};

/** `GET /templates` javobi. */
export type QuickRepliesResponse = { items: QuickReply[] };

/** `POST /templates/:id/render` javobi (2.12.5). */
export type RenderedQuickReply = { text: string; locale: string; missing: string[] };

/** `conversation.removed` payloadi. */
export type ConversationRemovedPayload = { clientId: string; mergedInto?: string };
