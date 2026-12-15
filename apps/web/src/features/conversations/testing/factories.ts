import { uuid } from '@/lib/uuid';
import type { Conversation, Message, QuickReply } from '../types';

// Test fabrikalari (F.15.0.2): backend DTO shakli (`../types.ts`). Faqat testlar/MSW uchun.

let seq = 0;
const next = () => ++seq;

/** `lastMessage.at` har safar kattaroq: yangi qator tartibda tepaga tushadi. */
function at(n: number): string {
  return new Date(Date.UTC(2026, 11, 1, 10, 0, 0) + n * 60_000).toISOString();
}

export function makeConversation(over: Partial<Conversation> = {}): Conversation {
  const n = next();
  return {
    clientId: uuid(),
    clientNumber: 1000 + n,
    name: `Mijoz ${n}`,
    avatarUrl: null,
    starred: false,
    segment: 'RETAIL',
    ownerId: null,
    ownerName: null,
    activeDealId: null,
    activeDealStatus: 'OPEN',
    needsReply: false,
    unreadCount: 0,
    lastReadAt: null,
    channel: 'TELEGRAM',
    channels: ['TELEGRAM'],
    lastMessage: {
      id: uuid(),
      type: 'TEXT',
      preview: `Salom ${n}`,
      direction: 'IN',
      authorType: 'CLIENT',
      channel: 'TELEGRAM',
      status: null,
      at: at(n),
    },
    lastInboundAt: at(n),
    lastInboundPreview: `Salom ${n}`,
    lastInboundChannel: 'TELEGRAM',
    presence: { viewers: [], typers: [] },
    ...over,
  };
}

export function makeMessage(over: Partial<Message> = {}): Message {
  const n = next();
  return {
    id: uuid(),
    clientId: uuid(),
    dealId: null,
    direction: 'IN',
    type: 'TEXT',
    authorType: 'CLIENT',
    author: null,
    channel: 'TELEGRAM',
    account: null,
    address: null,
    text: `Xabar ${n}`,
    payload: {},
    clientDeleted: false,
    editedAt: null,
    file: null,
    replyTo: null,
    forwardedFromId: null,
    mentions: [],
    status: null,
    failReason: null,
    attempts: 0,
    purpose: null,
    sentAt: null,
    deliveredAt: null,
    readAt: null,
    failedAt: null,
    occurredAt: at(1000 + n),
    batchId: null,
    starred: false,
    ownerAtSend: null,
    transcript: null,
    warnings: [],
    ...over,
  };
}

export function makeQuickReply(over: Partial<QuickReply> = {}): QuickReply {
  const n = next();
  return {
    id: uuid(),
    segment: null,
    command: `javob${n}`,
    name: `Javob ${n}`,
    textUz: `Assalomu alaykum, {client}! ${n}`,
    textRu: '',
    channels: [],
    position: n,
    updatedAt: at(n),
    version: 0,
    ...over,
  };
}

/** Sahifalash uchun kursor (testda shaffof satr). */
export const cursorOf = (n: number): string => `cursor-${n}`;
