import type { FailReason, MessageType } from '@azauto/shared';
import { redis } from '../../lib/redis.js';
import { openFileStream } from '../files/files.service.js';
import type {
  ChannelAccountView,
  ChannelAdapter,
  ChannelCapabilities,
  InboundEvent,
  OutboundSendRequest,
  SendResult,
} from './channels.js';

/**
 * TEST adapter (2.10.5): haqiqiy kanalsiz yadro qoidalarini (oyna, mazmun, uzunlik, qayta
 * urinish) tekshirish uchun. Xatti-harakat `ChannelAccount.config` bilan boshqariladi:
 * - `capabilities`: standart imkoniyatlar ustidan yoziladi;
 * - `behavior`: `{ type: 'OK' }` | `{ type: 'FAIL', reason, retryable }` |
 *   `{ type: 'FAIL_TIMES', n, reason? }` | `{ type: 'DELAY', ms }` | `{ type: 'AMBIGUOUS' }`;
 * - `mediaFailTimes`: kiruvchi media `fetchMedia` shuncha marta xato beradi;
 * - matnda `#fail:REASON` bo'lsa o'sha xabar shu sabab bilan rad etiladi.
 */

export const DEFAULT_TEST_CAPABILITIES: ChannelCapabilities = {
  writable: true,
  canInitiateByPhone: true,
  replyWindow: { hours: 24, humanAgentHours: 168 },
  maxTextLength: 4096,
  splitLongText: true,
  supports: {
    image: true,
    video: true,
    audio: true,
    voice: true,
    file: true,
    location: true,
    sticker: true,
    reply: true,
    caption: true,
  },
  captionMaxLength: 1024,
  voiceMimeTypes: ['audio/ogg', 'audio/webm', 'audio/mp4'],
  maxFileBytes: 50 * 1024 * 1024,
  receipts: { delivered: true, read: true },
  receivesClientEdits: true,
  deletedContentPolicy: 'MARK',
  canEditOutbound: false,
};

export const OUTBOX_LIMIT = 1000;
export const outboxKey = (accountId: string) => `testchannel:outbox:${accountId}`;

type Behavior =
  | { type: 'OK' }
  | { type: 'FAIL'; reason?: string; retryable?: boolean }
  | { type: 'FAIL_TIMES'; n: number; reason?: string }
  | { type: 'DELAY'; ms: number }
  | { type: 'AMBIGUOUS' };

function behaviorOf(account: ChannelAccountView): Behavior {
  const b = account.config.behavior as Behavior | string | undefined;
  if (!b || b === 'OK') return { type: 'OK' };
  return typeof b === 'string' ? { type: 'OK' } : b;
}

export function testCapabilities(account: ChannelAccountView): ChannelCapabilities {
  const o = (account.config.capabilities ?? {}) as Partial<ChannelCapabilities>;
  return {
    ...DEFAULT_TEST_CAPABILITIES,
    ...o,
    supports: { ...DEFAULT_TEST_CAPABILITIES.supports, ...(o.supports ?? {}) },
    receipts: { ...DEFAULT_TEST_CAPABILITIES.receipts, ...(o.receipts ?? {}) },
  };
}

export interface OutboxItem {
  messageId: string;
  externalIds: string[];
  to: { identityExternalId?: string; address?: string };
  type: MessageType;
  text?: string;
  fileId?: string;
  location?: { lat: number; lng: number; label?: string };
  humanAgent: boolean;
  authorType: string;
  replyToExternalId?: string;
  at: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Kiruvchi `raw`: `{ events: InboundEvent[] }` (vaqtlar ISO satr bo'lishi mumkin). */
export function reviveEvents(raw: unknown): InboundEvent[] {
  const events = ((raw as { events?: unknown[] })?.events ?? []) as Array<Record<string, unknown>>;
  return events.map((e) => ({ ...e, at: new Date(e.at as string) }) as unknown as InboundEvent);
}

export const testChannelAdapter: ChannelAdapter = {
  channel: 'TEST',
  // --- 6-modul --- (6.4.9): provayderga bormaydi, sandbox'da ham ishlaydi.
  sandboxSafe: true,

  capabilities: testCapabilities,

  async send(req: OutboundSendRequest): Promise<SendResult> {
    const forced = req.text ? /#fail:([A-Z_]+)/.exec(req.text) : null;
    if (forced) return { ok: false, reason: forced[1] as FailReason, retryable: false };
    const b = behaviorOf(req.account);
    switch (b.type) {
      case 'FAIL':
        return {
          ok: false,
          reason: b.reason ?? 'PROVIDER_ERROR',
          retryable: !!b.retryable,
          detail: 'test adapter: FAIL',
        };
      case 'FAIL_TIMES': {
        const n = await redis.incr(`testchannel:fail:${req.messageId}`);
        await redis.expire(`testchannel:fail:${req.messageId}`, 3600);
        if (n <= b.n) {
          return {
            ok: false,
            reason: b.reason ?? 'NETWORK_ERROR',
            retryable: true,
            detail: `test adapter: urinish ${n}`,
          };
        }
        break;
      }
      case 'DELAY':
        await sleep(b.ms);
        break;
      case 'AMBIGUOUS':
        return { ok: false, reason: 'NETWORK_ERROR', retryable: false, ambiguous: true };
      default:
        break;
    }
    const caps = testCapabilities(req.account);
    const parts =
      req.text && caps.splitLongText && req.text.length > caps.maxTextLength
        ? Math.ceil(req.text.length / caps.maxTextLength)
        : 1;
    const externalIds = Array.from({ length: parts }, (_, i) =>
      parts > 1 ? `out-${req.messageId}-p${i}` : `out-${req.messageId}`,
    );
    const item: OutboxItem = {
      messageId: req.messageId,
      externalIds,
      to: {
        ...(req.to.identity ? { identityExternalId: req.to.identity.externalId } : {}),
        ...(req.to.address ? { address: req.to.address } : {}),
      },
      type: req.type,
      ...(req.text !== undefined ? { text: req.text } : {}),
      ...(req.file ? { fileId: req.file.id } : {}),
      ...(req.location ? { location: req.location } : {}),
      humanAgent: req.humanAgent,
      authorType: req.authorType,
      ...(req.replyToExternalId ? { replyToExternalId: req.replyToExternalId } : {}),
      at: new Date().toISOString(),
    };
    const key = outboxKey(req.account.id);
    await redis.multi().rpush(key, JSON.stringify(item)).ltrim(key, -OUTBOX_LIMIT, -1).exec();
    return { ok: true, externalIds, status: 'SENT', at: new Date() };
  },

  verifyWebhook() {
    return true;
  },

  parseWebhook(req) {
    return Promise.resolve(reviveEvents(req.body));
  },

  async fetchMedia(ref, account) {
    const failTimes = Number(account.config.mediaFailTimes ?? 0);
    if (failTimes > 0) {
      const key = `testchannel:mediafail:${ref.id ?? ref.fileId}`;
      const n = await redis.incr(key);
      await redis.expire(key, 3600);
      if (n <= failTimes) throw new Error(`test adapter: media urinish ${n}`);
    }
    if (!ref.fileId) throw new Error("test adapter: fileId yo'q");
    const f = await openFileStream(ref.fileId);
    return { stream: f.body, mime: f.mime, size: f.size, ...(ref.name ? { name: ref.name } : {}) };
  },

  listStickers(account) {
    const list = account.config.stickers as Array<{ externalStickerId: string; emoji?: string }>;
    return Promise.resolve(list ?? [{ externalStickerId: 'test-like', emoji: '👍' }]);
  },
};

export async function readOutbox(accountId: string): Promise<OutboxItem[]> {
  const rows = await redis.lrange(outboxKey(accountId), 0, -1);
  return rows.map((r) => JSON.parse(r) as OutboxItem);
}
