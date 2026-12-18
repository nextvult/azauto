import type { Readable } from 'node:stream';
import type { Channel, FailReason, MessageAuthorType, MessageType, Segment } from '@azauto/shared';
import { logger } from '../../lib/logger.js';
import { prisma, type Db } from '../../lib/prisma.js';
import type { FileView } from '../files/files.service.js';

/**
 * Kanal adapter interfeysi (2.10.2, kanonik; 9.3.1 shunga moslanadi) va registr.
 * Adapter Express'ni ham, Prisma'ni ham bilmaydi: faqat shu tiplar bilan ishlaydi (A.1.7).
 */

export interface ChannelAccountView {
  id: string;
  channel: Channel;
  name: string;
  externalAccountId: string | null;
  leadSourceId: string | null;
  /** `leadSource.segment`; `null` — faqat chiqish uchun, ikkala segmentga xizmat qiladi. */
  segment: Segment | null;
  isDefault: boolean;
  isActive: boolean;
  config: Record<string, unknown>;
}

export interface ClientIdentityView {
  id: string;
  channel: Channel;
  accountId: string;
  externalId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface MessageView {
  id: string;
  type: MessageType;
  text: string | null;
  payload: Record<string, unknown>;
  occurredAt: Date;
  externalIds: string[];
}

export interface ChannelCapabilities {
  writable: boolean;
  canInitiateByPhone: boolean;
  replyWindow: null | { hours: number; humanAgentHours?: number };
  maxTextLength: number;
  splitLongText: boolean;
  supports: {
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
  captionMaxLength?: number;
  voiceMimeTypes: string[];
  maxFileBytes: number;
  receipts: { delivered: boolean; read: boolean };
  receivesClientEdits: boolean;
  deletedContentPolicy: 'HIDE' | 'MARK';
  canEditOutbound: boolean;
}

export interface OutboundSendRequest {
  messageId: string;
  account: ChannelAccountView;
  to: { identity?: ClientIdentityView; address?: string };
  type: MessageType;
  text?: string;
  file?: FileView & { open(): Promise<Readable> };
  location?: { lat: number; lng: number; label?: string };
  sticker?: { externalStickerId?: string };
  replyToExternalId?: string;
  humanAgent: boolean;
  lastInbound?: MessageView;
  authorType: MessageAuthorType;
}

export type SendResult =
  | {
      ok: true;
      externalIds: string[];
      status?: 'SENT' | 'DELIVERED';
      at?: Date;
      warnings?: string[];
    }
  | { ok: false; reason: FailReason; retryable: boolean; ambiguous?: boolean; detail?: string };

export interface IdentityRef {
  externalId: string;
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  phone?: string;
}

/** Kanal bergan media havolasi (adapterga xos). */
export type RemoteMediaRef = {
  id?: string;
  url?: string;
  fileId?: string;
  mime?: string;
  name?: string;
  size?: number;
};

export type InboundEvent =
  | {
      kind: 'message';
      externalId: string;
      at: Date;
      from: IdentityRef;
      echo?: { crmMessageId?: string };
      type: MessageType;
      text?: string;
      media?: RemoteMediaRef;
      location?: { lat: number; lng: number; label?: string };
      contact?: { name: string; phones: string[] };
      payload?: Record<string, unknown>;
      replyToExternalId?: string;
      albumId?: string;
      phones?: string[];
      platformAuto?: boolean;
    }
  | {
      kind: 'status';
      externalId: string;
      status: 'DELIVERED' | 'READ' | 'FAILED';
      at: Date;
      reason?: FailReason;
      detail?: string;
    }
  | { kind: 'readUpTo'; from: IdentityRef; at: Date }
  | { kind: 'edited'; externalId: string; text: string; at: Date }
  | { kind: 'deleted'; externalId: string; at: Date };

export interface RawWebhookRequest {
  headers: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  rawBody?: Buffer;
}
export type WebhookChallenge = { challenge: string };
export interface StickerItem {
  externalStickerId: string;
  emoji?: string;
  previewUrl?: string;
}

export interface ChannelAdapter {
  channel: Channel;
  capabilities(account: ChannelAccountView): ChannelCapabilities;
  send(req: OutboundSendRequest): Promise<SendResult>;
  preflight?(
    req: OutboundSendRequest,
  ):
    | { ok: true; warnings: string[]; mode?: string }
    | { ok: false; reason: FailReason; detail?: string };
  verifyWebhook?(req: RawWebhookRequest, account: ChannelAccountView): boolean | WebhookChallenge;
  parseWebhook?(req: RawWebhookRequest, account: ChannelAccountView): Promise<InboundEvent[]>;
  fetchMedia?(
    ref: RemoteMediaRef,
    account: ChannelAccountView,
  ): Promise<{ stream: Readable; mime?: string; size?: number; name?: string }>;
  transcode?(file: FileView, to: string): Promise<FileView>;
  listStickers?(account: ChannelAccountView): Promise<StickerItem[]>;
  // --- 6-modul --- (6.4.9): provayderga bormaydigan adapter (sinov kanali) —
  // `INTEGRATIONS_MODE=sandbox`da ham chaqiriladi. Qolganlari sandbox'da chaqirilmaydi.
  sandboxSafe?: boolean;
}

// --- 9-modul --- (9.2.7): sandbox'da yuborish `SandboxOutbox`ga yoziladi (9-modul qo'yadi).
export const sandboxOutboundHook: {
  record?: (req: OutboundSendRequest) => Promise<string | null>;
} = {};

const adapters = new Map<Channel, ChannelAdapter>();

/** `registerChannelAdapter` (S.3.3): ilova ishga tushganda (api va worker). Bir kanalga bitta. */
export function registerChannelAdapter(adapter: ChannelAdapter): void {
  if (adapters.has(adapter.channel)) {
    logger.warn({ channel: adapter.channel }, 'kanal adapteri almashtirildi');
  }
  adapters.set(adapter.channel, adapter);
}

export function getAdapter(channel: Channel): ChannelAdapter | null {
  return adapters.get(channel) ?? null;
}

/** Faqat testlar uchun. */
export function unregisterChannelAdapter(channel: Channel): void {
  adapters.delete(channel);
}

/** Yozish mumkin bo'lmagan kanallar (2.7.3): telefon va forma. */
export const NON_WRITABLE_CHANNELS: Channel[] = ['PHONE', 'FORM'];

// --- Akkaunt ko'rinishi ---

export const accountSelect = {
  id: true,
  channel: true,
  name: true,
  externalAccountId: true,
  leadSourceId: true,
  isDefault: true,
  isActive: true,
  config: true,
  deletedAt: true,
} as const;

type AccountRow = {
  id: string;
  channel: Channel;
  name: string;
  externalAccountId: string | null;
  leadSourceId: string | null;
  isDefault: boolean;
  isActive: boolean;
  config: unknown;
  deletedAt: Date | null;
};

export function toAccountView(a: AccountRow, segment: Segment | null): ChannelAccountView {
  return {
    id: a.id,
    channel: a.channel,
    name: a.name,
    externalAccountId: a.externalAccountId,
    leadSourceId: a.leadSourceId,
    segment,
    isDefault: a.isDefault,
    isActive: a.isActive && !a.deletedAt,
    config: (a.config ?? {}) as Record<string, unknown>,
  };
}

/** Akkauntlar (segmenti bilan) — o'chirilmaganlar. */
export async function loadAccounts(
  db: Db = prisma,
  where: { ids?: string[]; channel?: Channel } = {},
): Promise<ChannelAccountView[]> {
  const rows = await db.channelAccount.findMany({
    where: {
      deletedAt: null,
      ...(where.ids ? { id: { in: where.ids } } : {}),
      ...(where.channel ? { channel: where.channel } : {}),
    },
    orderBy: { createdAt: 'asc' },
    select: accountSelect,
  });
  const lsIds = [...new Set(rows.map((r) => r.leadSourceId).filter((x): x is string => !!x))];
  const ls = lsIds.length
    ? await db.leadSource.findMany({
        where: { id: { in: lsIds } },
        select: { id: true, segment: true },
      })
    : [];
  const seg = new Map(ls.map((l) => [l.id, l.segment]));
  return rows.map((r) =>
    toAccountView(r, r.leadSourceId ? (seg.get(r.leadSourceId) ?? null) : null),
  );
}

export async function loadAccount(id: string, db: Db = prisma): Promise<ChannelAccountView | null> {
  return (await loadAccounts(db, { ids: [id] }))[0] ?? null;
}

/** Akkaunt shu mijoz segmentiga xizmat qiladimi (2.7.3). */
export const accountServes = (a: ChannelAccountView, segment: Segment) =>
  a.segment === null || a.segment === segment;

/** Akkaunt orqali yozsa bo'ladimi: faol, adapter bor, kanal yoziladigan. */
export function writableCaps(a: ChannelAccountView): ChannelCapabilities | null {
  if (!a.isActive || NON_WRITABLE_CHANNELS.includes(a.channel)) return null;
  const adapter = getAdapter(a.channel);
  if (!adapter) return null;
  const caps = adapter.capabilities(a);
  return caps.writable ? caps : null;
}

export function identityView(i: {
  id: string;
  channel: Channel;
  accountId: string;
  externalId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}): ClientIdentityView {
  return {
    id: i.id,
    channel: i.channel,
    accountId: i.accountId,
    externalId: i.externalId,
    username: i.username,
    displayName: i.displayName,
    avatarUrl: i.avatarUrl,
  };
}

export function identityAddress(i: ClientIdentityView): string {
  return i.username ? `@${i.username}` : (i.displayName ?? i.externalId);
}
