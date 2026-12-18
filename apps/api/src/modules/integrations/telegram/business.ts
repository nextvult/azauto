import { Readable } from 'node:stream';
import type { MessageType } from '@azauto/shared';
import { logger } from '../../../lib/logger.js';
import type {
  ChannelAccountView,
  ChannelAdapter,
  ChannelCapabilities,
  InboundEvent,
  OutboundSendRequest,
  RawWebhookRequest,
  RemoteMediaRef,
  SendResult,
} from '../../conversations/channels.js';
import { HttpError } from '../core/http.js';
import { loadSecrets } from '../core/integrations.service.js';
import { pausedFor } from '../core/rateLimit.js';
import {
  callBot,
  downloadBotFile,
  splitText,
  stripMarkdown,
  TgApiError,
  waitRateLimit,
} from './botApi.js';

/**
 * `TELEGRAM_BUSINESS` kanal adapteri (9.4): kompaniya akkauntiga Business orqali ulangan bot.
 * `ChannelAccount.externalAccountId = business_connection_id`, `config.integrationId` — bot,
 * `config.tgUserId` — kompaniya akkaunti (echo aniqlash), `config.isEnabled`/`canReply`.
 */

export const TG_MAX_TEXT = 4096;
export const TG_MAX_CAPTION = 1024;
/** Bot API orqali yuklab olish chegarasi (9.4.4). */
export const TG_DOWNLOAD_LIMIT = 20 * 1024 * 1024;

export const TG_BUSINESS_CAPS: ChannelCapabilities = {
  writable: true,
  canInitiateByPhone: false,
  // Business bot mijoz oxirgi 24 soatda yozgan chatga javob bera oladi.
  replyWindow: { hours: 24 },
  maxTextLength: TG_MAX_TEXT,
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
  captionMaxLength: TG_MAX_CAPTION,
  voiceMimeTypes: ['audio/ogg'],
  maxFileBytes: 50 * 1024 * 1024,
  receipts: { delivered: false, read: false },
  receivesClientEdits: true,
  deletedContentPolicy: 'MARK',
  canEditOutbound: false,
};

// --- Telegram update turlari (faqat kerakli maydonlar) ---

export interface TgChat {
  id: number;
  type?: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  title?: string;
}
interface TgFileBase {
  file_id: string;
  file_unique_id?: string;
  file_size?: number;
  mime_type?: string;
  file_name?: string;
}
export interface TgMessage {
  message_id: number;
  date: number;
  edit_date?: number;
  business_connection_id?: string;
  chat: TgChat;
  from?: {
    id: number;
    is_bot?: boolean;
    first_name?: string;
    last_name?: string;
    username?: string;
  };
  text?: string;
  caption?: string;
  photo?: Array<TgFileBase & { width: number; height: number }>;
  video?: TgFileBase;
  video_note?: TgFileBase;
  voice?: TgFileBase;
  audio?: TgFileBase;
  document?: TgFileBase;
  sticker?: TgFileBase & { emoji?: string; set_name?: string };
  animation?: TgFileBase;
  location?: { latitude: number; longitude: number };
  venue?: { location: { latitude: number; longitude: number }; title?: string; address?: string };
  contact?: { phone_number: string; first_name?: string; last_name?: string; user_id?: number };
  reply_to_message?: { message_id: number };
  media_group_id?: string;
}
export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  edited_message?: TgMessage;
  callback_query?: {
    id: string;
    from: { id: number; username?: string; first_name?: string };
    message?: TgMessage;
    data?: string;
  };
  business_connection?: {
    id: string;
    user: { id: number; first_name?: string; last_name?: string; username?: string };
    user_chat_id?: number;
    date: number;
    can_reply?: boolean;
    rights?: { can_reply?: boolean };
    is_enabled: boolean;
  };
  business_message?: TgMessage;
  edited_business_message?: TgMessage;
  deleted_business_messages?: {
    business_connection_id: string;
    chat: TgChat;
    message_ids: number[];
  };
}

export const msgExternalId = (chatId: number | string, messageId: number | string) =>
  `${chatId}:${messageId}`;

export function chatDisplayName(c: { first_name?: string; last_name?: string; title?: string }) {
  return [c.first_name, c.last_name].filter(Boolean).join(' ').trim() || c.title || undefined;
}

function mediaOf(m: TgMessage): { type: MessageType; media?: RemoteMediaRef } | null {
  const ref = (f: TgFileBase, mime?: string): RemoteMediaRef => ({
    fileId: f.file_id,
    ...(f.file_unique_id ? { id: f.file_unique_id } : {}),
    ...(f.mime_type || mime ? { mime: f.mime_type ?? mime } : {}),
    ...(f.file_name ? { name: f.file_name } : {}),
    ...(f.file_size ? { size: f.file_size } : {}),
  });
  if (m.photo?.length) {
    const p = [...m.photo].sort((a, b) => b.width * b.height - a.width * a.height)[0]!;
    return { type: 'IMAGE', media: ref(p, 'image/jpeg') };
  }
  if (m.video) return { type: 'VIDEO', media: ref(m.video, 'video/mp4') };
  if (m.video_note) return { type: 'VIDEO', media: ref(m.video_note, 'video/mp4') };
  if (m.animation) return { type: 'VIDEO', media: ref(m.animation, 'video/mp4') };
  if (m.voice) return { type: 'VOICE', media: ref(m.voice, 'audio/ogg') };
  if (m.audio) return { type: 'AUDIO', media: ref(m.audio, 'audio/mpeg') };
  if (m.document) return { type: 'FILE', media: ref(m.document) };
  if (m.sticker) return { type: 'STICKER', media: ref(m.sticker, 'image/webp') };
  return null;
}

/** Bitta `business_message` → `InboundEvent` (sof). Qo'llab-quvvatlanmagan tur — `null`. */
export function messageEvent(m: TgMessage, ownerTgUserId?: string | null): InboundEvent | null {
  const chat = m.chat;
  const echo = !!ownerTgUserId && !!m.from && String(m.from.id) === ownerTgUserId;
  const displayName = chatDisplayName(chat);
  const from = {
    externalId: String(chat.id),
    ...(chat.username ? { username: chat.username } : {}),
    ...(displayName ? { displayName } : {}),
  };
  const base = {
    kind: 'message' as const,
    externalId: msgExternalId(chat.id, m.message_id),
    at: new Date(m.date * 1000),
    from,
    ...(echo ? { echo: {} } : {}),
    ...(m.reply_to_message
      ? { replyToExternalId: msgExternalId(chat.id, m.reply_to_message.message_id) }
      : {}),
    ...(m.media_group_id ? { albumId: m.media_group_id } : {}),
  };
  const text = m.text ?? m.caption;
  const md = mediaOf(m);
  if (md)
    return {
      ...base,
      type: md.type,
      ...(text ? { text } : {}),
      ...(md.media ? { media: md.media } : {}),
    };
  if (m.location || m.venue) {
    const loc = m.location ?? m.venue!.location;
    return {
      ...base,
      type: 'LOCATION',
      location: {
        lat: loc.latitude,
        lng: loc.longitude,
        ...(m.venue?.title ? { label: m.venue.title } : {}),
      },
    };
  }
  if (m.contact) {
    const own = m.contact.user_id !== undefined && m.contact.user_id === chat.id;
    return {
      ...base,
      type: 'CONTACT',
      contact: {
        name: chatDisplayName(m.contact) ?? m.contact.phone_number,
        phones: [m.contact.phone_number],
      },
      // 9.3.2: raqam faqat kanal aniq bersa (mijoz o'z kontaktini yuborgan).
      ...(own && !echo ? { phones: [m.contact.phone_number] } : {}),
    };
  }
  if (typeof text === 'string') return { ...base, type: 'TEXT', text };
  return null;
}

/** Webhook tanasi (bitta update) → hodisalar. Sof funksiya: bazaga va tarmoqqa tegmaydi. */
export function parseBusinessUpdate(u: TgUpdate, account: ChannelAccountView): InboundEvent[] {
  const owner = typeof account.config.tgUserId === 'string' ? account.config.tgUserId : null;
  if (u.business_message) {
    const ev = messageEvent(u.business_message, owner);
    return ev ? [ev] : [];
  }
  if (u.edited_business_message) {
    const m = u.edited_business_message;
    const text = m.text ?? m.caption;
    if (typeof text !== 'string') return [];
    return [
      {
        kind: 'edited',
        externalId: msgExternalId(m.chat.id, m.message_id),
        text,
        at: new Date((m.edit_date ?? m.date) * 1000),
      },
    ];
  }
  if (u.deleted_business_messages) {
    const d = u.deleted_business_messages;
    const at = new Date();
    return d.message_ids.map((id) => ({
      kind: 'deleted' as const,
      externalId: msgExternalId(d.chat.id, id),
      at,
    }));
  }
  return [];
}

// --- Chiquvchi ---

const FILE_METHODS: Partial<Record<MessageType, { method: string; field: string }>> = {
  IMAGE: { method: 'sendPhoto', field: 'photo' },
  VIDEO: { method: 'sendVideo', field: 'video' },
  VOICE: { method: 'sendVoice', field: 'voice' },
  AUDIO: { method: 'sendAudio', field: 'audio' },
  FILE: { method: 'sendDocument', field: 'document' },
  STICKER: { method: 'sendSticker', field: 'sticker' },
};

const fail = (
  reason: string,
  retryable: boolean,
  detail?: string,
  ambiguous?: boolean,
): SendResult => ({
  ok: false,
  reason,
  retryable,
  ...(detail ? { detail: detail.slice(0, 200) } : {}),
  ...(ambiguous ? { ambiguous: true } : {}),
});

/** Bot API / HTTP xatosi → `SendResult` (9.2.4 tasnifi). */
export function classifySendError(err: unknown): SendResult {
  if (err instanceof HttpError) {
    if (err.kind === 'BLOCKED') return fail('CHANNEL_DISCONNECTED', false, 'INTEGRATIONS_OFF');
    if (err.ambiguous) return fail('NETWORK_ERROR', true, err.kind, true);
    return fail('NETWORK_ERROR', true, err.kind);
  }
  if (err instanceof TgApiError) {
    const d = err.description;
    if (err.status === 429)
      return fail('RATE_LIMITED', true, `retry_after=${err.retryAfter ?? ''}`);
    if (err.status === 401 || err.status === 404)
      return fail('CHANNEL_DISCONNECTED', false, 'TG_BOT_TOKEN_INVALID');
    if (err.status === 403) {
      if (/business|can't reply|not enough rights|BUSINESS_PEER/i.test(d))
        return fail('CHANNEL_DISCONNECTED', false, 'TG_BUSINESS_NO_RIGHTS');
      return fail('RECIPIENT_NOT_FOUND', false, d);
    }
    if (err.status === 400) {
      if (/chat not found|user not found|PEER_ID_INVALID/i.test(d))
        return fail('RECIPIENT_NOT_FOUND', false, d);
      if (/too big|too long|wrong file|can't parse|type of file/i.test(d))
        return fail('CONTENT_UNSUPPORTED', false, d);
      return fail('PROVIDER_ERROR', false, d);
    }
    return fail('PROVIDER_ERROR', err.status >= 500, d);
  }
  return fail('PROVIDER_ERROR', true, err instanceof Error ? err.message : String(err));
}

async function streamToBuffer(s: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of s) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
  return Buffer.concat(chunks);
}

function noRights(account: ChannelAccountView): boolean {
  return account.config.isEnabled === false || account.config.canReply === false;
}

export const telegramBusinessAdapter: ChannelAdapter = {
  channel: 'TELEGRAM_BUSINESS',

  capabilities: () => TG_BUSINESS_CAPS,

  preflight(req) {
    // 9.4.3: ulanish o'chiq yoki javob huquqi yo'q (`detail` `send`da: `TG_BUSINESS_NO_RIGHTS`).
    if (noRights(req.account)) return { ok: false, reason: 'CHANNEL_DISCONNECTED' };
    return { ok: true, warnings: [] };
  },

  parseWebhook(req: RawWebhookRequest, account) {
    return Promise.resolve(parseBusinessUpdate(req.body as TgUpdate, account));
  },

  async send(req: OutboundSendRequest): Promise<SendResult> {
    const acc = req.account;
    if (noRights(acc)) return fail('CHANNEL_DISCONNECTED', false, 'TG_BUSINESS_NO_RIGHTS');
    const integrationId = acc.config.integrationId as string | undefined;
    const connectionId = acc.externalAccountId;
    const chatId = req.to.identity?.externalId;
    if (!integrationId || !connectionId) return fail('CHANNEL_DISCONNECTED', false, 'NO_BOT');
    if (!chatId) return fail('NO_ADDRESS', false);
    const token = (await loadSecrets(integrationId))['botToken'];
    if (!token) return fail('CHANNEL_DISCONNECTED', false, 'INTEGRATION_SECRET_MISSING');
    if ((await pausedFor(integrationId)) > 0) return fail('RATE_LIMITED', true, 'paused');

    const base: Record<string, unknown> = {
      business_connection_id: connectionId,
      chat_id: chatId,
    };
    const replyTo = req.replyToExternalId?.split(':')[1];
    const reply = replyTo
      ? { reply_parameters: { message_id: Number(replyTo), allow_sending_without_reply: true } }
      : {};
    const text = req.text ? stripMarkdown(req.text) : '';
    const ids: string[] = [];
    const call = async (method: string, params: Record<string, unknown> | FormData) => {
      if (!(await waitRateLimit(integrationId, chatId))) {
        throw new TgApiError(429, 'local rate limit');
      }
      const r = await callBot<{ message_id: number }>(token, method, params, { integrationId });
      ids.push(`${chatId}:${r.message_id}`);
    };
    try {
      const fm = FILE_METHODS[req.type];
      if (req.type === 'LOCATION' && req.location) {
        await call('sendLocation', {
          ...base,
          ...reply,
          latitude: req.location.lat,
          longitude: req.location.lng,
        });
      } else if (req.type === 'STICKER' && req.sticker?.externalStickerId) {
        await call('sendSticker', { ...base, ...reply, sticker: req.sticker.externalStickerId });
      } else if (fm && req.file) {
        const parts = text ? splitText(text, TG_MAX_CAPTION) : [];
        const caption = req.type === 'STICKER' ? undefined : parts.shift();
        const rest = req.type === 'STICKER' ? (text ? splitText(text, TG_MAX_TEXT) : []) : parts;
        const form = new FormData();
        for (const [k, v] of Object.entries({ ...base })) form.append(k, String(v));
        if (replyTo) form.append('reply_parameters', JSON.stringify(reply.reply_parameters));
        if (caption) form.append('caption', caption);
        const buf = await streamToBuffer(await req.file.open());
        form.append(
          fm.field,
          new Blob([new Uint8Array(buf)], { type: req.file.mime }),
          req.file.name,
        );
        await call(fm.method, form);
        for (const p of rest) await call('sendMessage', { ...base, text: p });
      } else {
        if (!text) return fail('CONTENT_UNSUPPORTED', false, req.type);
        const parts = splitText(text, TG_MAX_TEXT);
        for (let i = 0; i < parts.length; i++) {
          await call('sendMessage', { ...base, ...(i === 0 ? reply : {}), text: parts[i] });
        }
      }
    } catch (err) {
      const r = classifySendError(err);
      if (ids.length) {
        // Bir qismi ketdi: qayta yuborish takror beradi — muvaffaqiyat + ogohlantirish.
        logger.warn(
          { messageId: req.messageId, sent: ids.length, r },
          'telegram: qisman yuborildi',
        );
        return { ok: true, externalIds: ids, status: 'SENT', warnings: ['TG_PARTIAL_SEND'] };
      }
      return r;
    }
    return { ok: true, externalIds: ids, status: 'SENT', at: new Date() };
  },

  async fetchMedia(ref, account) {
    const integrationId = account.config.integrationId as string | undefined;
    if (!integrationId || !ref.fileId) throw new Error('TG_MEDIA_REF_INVALID');
    if (ref.size && ref.size > TG_DOWNLOAD_LIMIT) throw new Error('TG_FILE_TOO_BIG');
    const token = (await loadSecrets(integrationId))['botToken'];
    if (!token) throw new Error('INTEGRATION_SECRET_MISSING');
    let file: { file_path?: string; file_size?: number };
    try {
      file = await callBot(token, 'getFile', { file_id: ref.fileId }, { integrationId });
    } catch (err) {
      if (err instanceof TgApiError && /too big/i.test(err.description))
        throw new Error('TG_FILE_TOO_BIG', { cause: err });
      throw err;
    }
    if (!file.file_path) throw new Error('TG_FILE_TOO_BIG');
    const buf = await downloadBotFile(token, file.file_path);
    return {
      stream: Readable.from(buf),
      size: buf.length,
      ...(ref.mime ? { mime: ref.mime } : {}),
      ...(ref.name ? { name: ref.name } : {}),
    };
  },
};
