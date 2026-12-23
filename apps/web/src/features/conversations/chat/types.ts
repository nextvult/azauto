import type { Channel, ComposeMode, Locale, Segment } from '@azauto/shared';
import type { Conversation, Message } from '../types';

// Chat uchun backend javob turlari (shared'da yo'q). Xabar DTO'si va suhbat qatori `../types` da (F5-Inbox).
// Manba: apps/api/src/modules/conversations/{inbox.service,history.service,drafts.service}.ts,
// apps/api/src/modules/files/files.routes.ts, users.service.ts (`userBasicSelect`).

/** Kanal oynasi (2.7.3, 2.10.3). */
export type ComposeWindow =
  | { state: 'OPEN'; expiresAt: string }
  | { state: 'HUMAN_AGENT'; expiresAt: string }
  | { state: 'CLOSED' }
  | { state: 'NONE' };

export type ComposeSupports = {
  image: boolean;
  video: boolean;
  audio: boolean;
  voice: boolean;
  file: boolean;
  location: boolean;
  sticker: boolean;
  reply: boolean;
  caption: boolean;
};

/** `compose.targets[]` (inbox.service.ts `getConversation`). */
export type ComposeTarget = {
  key: string;
  channel: Channel;
  accountId: string;
  accountName: string;
  identityId: string | null;
  address: string;
  isNewChat: boolean;
  window: ComposeWindow;
  supports: ComposeSupports;
  maxFileBytes: number;
  maxTextLength: number;
  captionMaxLength: number | null;
  voiceMimeTypes: string[];
};

/** `messages.interventionReasons` sozlamasi elementi (2.8.4). */
export type InterventionReason = {
  code: string;
  nameUz: string;
  nameRu: string;
  requiresComment: boolean;
};

export type Compose = {
  targets: ComposeTarget[];
  defaultTargetKey: string | null;
  owner: { id: string; name: string | null } | null;
  /** 2.8.3: oldindan bilish — sabab kerakmi va bugun berilganmi. */
  reason: { required: boolean; givenToday: boolean };
  /** `reason.required` bo'lsa sabablar ro'yxati, aks holda bo'sh. */
  reasons: InterventionReason[];
  ai: { available: boolean };
  transcriber: { available: boolean };
};

/** Qoralama (2.13): har xodim va har mijoz uchun alohida. */
export type DraftDto = {
  mode: ComposeMode;
  text: string;
  replyToId: string | null;
  fileIds: string[];
  targetKey: string | null;
  updatedAt?: string;
};

/** `GET /conversations/:clientId` (2.6.1). */
export type ConversationDetail = {
  conversation: Conversation | null;
  lastReadAt: string | null;
  client: {
    id: string;
    number: number | null;
    name: string | null;
    avatarUrl: string | null;
    locale: Locale;
    segment: Segment;
    isBlocked: boolean;
  };
  owner: { id: string; name: string | null } | null;
  activeDeal: {
    id: string;
    number: number;
    status: 'UNSORTED' | 'OPEN' | 'SPAM';
    stageId: string | null;
    needsReply: boolean;
    version: number;
  } | null;
  compose: Compose;
  draft: DraftDto | null;
};

/** Optimistic xabar holati (faqat frontendda). */
export type LocalState = {
  /** = `clientMessageId` (Idempotency-Key). */
  clientMessageId: string;
  status: 'sending' | 'failed';
  /** Tarjima qilingan xato matni (tarmoq/server). */
  error?: string;
  /** Qayta yuborish uchun asl so'rov tanasi. */
  body: SendBody;
  /** Pufakda ko'rsatish uchun biriktirilgan fayllar (server javobigacha). */
  files: UploadedFile[];
};

/** Keshdagi xabar: serverniki yoki optimistic (`local` bor). */
export type ChatMessage = Message & { local?: LocalState };

/** `GET /conversations/:clientId/messages` (2.6.2). `items` o'sish tartibida. */
export type MessagesPage = {
  items: ChatMessage[];
  prevCursor: string | null;
  nextCursor: string | null;
};

/** `POST /conversations/:clientId/messages` tanasi (shared `sendMessageBody`). */
export type SendBody = {
  clientMessageId: string;
  mode: ComposeMode;
  text?: string;
  fileIds?: string[];
  replyToId?: string;
  target?: { channel: Channel; accountId: string; identityId?: string; address?: string };
  expectedOwnerId?: string | null;
  interventionReason?: { code: string; comment?: string };
  mentions?: string[];
  templateId?: string;
};

/** `POST /files` javobi (2.11.3). */
export type UploadedFile = {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: string;
  url: string;
  previewUrl?: string;
};

/** `GET /users` (`users.readBasic`): `userBasicSelect`. */
export type StaffBasic = { id: string; name: string; role: string; isActive: boolean };

/** `GET /clients?q=` elementidan kerakli qism (forward oynasi). */
export type ClientSearchItem = { id: string; name: string | null; number?: number | null };

/** `409 MESSAGE_REASON_REQUIRED` / `MESSAGE_CLIENT_TAKEN` `details`. */
export type ReasonRequiredDetails = {
  ownerId: string;
  ownerName: string | null;
  reasons?: InterventionReason[];
};
