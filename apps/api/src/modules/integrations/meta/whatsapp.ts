import { normalizePhone, type MessageType } from '@azauto/shared';
import type {
  ChannelAccountView,
  ChannelAdapter,
  ChannelCapabilities,
  InboundEvent,
  OutboundSendRequest,
  RawWebhookRequest,
  SendResult,
} from '../../conversations/channels.js';
import { bufferStream } from '../../files/files.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { pausedFor, takeToken } from '../core/rateLimit.js';
import { graphCtxOf, signMediaUrl } from './app.service.js';
import { asArr, asObj, failOf, splitText, str, tsOf } from './common.js';
import { graph, graphRaw, GraphError } from './graph.js';
import { accCfg } from './messaging.js';

/** WhatsApp Cloud API (9.8). */

export const WA_TEXT_MAX = 4096;
export const WA_CAPTION_MAX = 1000;

export function whatsappCapabilities(): ChannelCapabilities {
  return {
    writable: true,
    canInitiateByPhone: true,
    replyWindow: { hours: 24 },
    maxTextLength: WA_TEXT_MAX,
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
    captionMaxLength: WA_CAPTION_MAX,
    voiceMimeTypes: ['audio/ogg'],
    maxFileBytes: 16 * 1024 * 1024,
    receipts: { delivered: true, read: true },
    receivesClientEdits: false,
    deletedContentPolicy: 'MARK',
    canEditOutbound: false,
  };
}

// --- Kiruvchi ---

const MEDIA_TYPES: Record<string, MessageType> = {
  image: 'IMAGE',
  video: 'VIDEO',
  audio: 'AUDIO',
  document: 'FILE',
  sticker: 'STICKER',
};

/** Bitta `messages[]` elementi (`contacts` — profil nomi uchun). `reaction` yozilmaydi (manba 3.3). */
export function parseWaMessage(
  m: Record<string, unknown>,
  contacts: Array<Record<string, unknown>>,
): InboundEvent[] {
  const id = str(m.id);
  const waId = str(m.from);
  const type = str(m.type);
  if (!id || !waId || !type || type === 'reaction') return [];
  const profile = contacts.find((c) => str(c.wa_id) === waId);
  const name = str(asObj(profile?.profile).name);
  const base = {
    kind: 'message' as const,
    externalId: id,
    at: tsOf(m.timestamp),
    from: { externalId: waId, phone: `+${waId}`, ...(name ? { displayName: name } : {}) },
    ...(str(asObj(m.context).id) ? { replyToExternalId: str(asObj(m.context).id)! } : {}),
  };
  if (type === 'text') return [{ ...base, type: 'TEXT', text: str(asObj(m.text).body) ?? '' }];
  if (type in MEDIA_TYPES) {
    const media = asObj(m[type]);
    const mt: MessageType = type === 'audio' && media.voice === true ? 'VOICE' : MEDIA_TYPES[type]!;
    return [
      {
        ...base,
        type: mt,
        ...(str(media.caption) ? { text: str(media.caption)! } : {}),
        media: {
          ...(str(media.id) ? { id: str(media.id)! } : {}),
          ...(str(media.mime_type) ? { mime: str(media.mime_type)!.split(';')[0]! } : {}),
          ...(str(media.filename) ? { name: str(media.filename)! } : {}),
        },
      },
    ];
  }
  if (type === 'location') {
    const l = asObj(m.location);
    const lat = Number(l.latitude);
    const lng = Number(l.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    const label = [str(l.name), str(l.address)].filter(Boolean).join(', ');
    return [{ ...base, type: 'LOCATION', location: { lat, lng, ...(label ? { label } : {}) } }];
  }
  if (type === 'contacts') {
    return asArr(m.contacts)
      .map(asObj)
      .map((c, i) => ({
        ...base,
        externalId: i ? `${id}#${i}` : id,
        type: 'CONTACT' as const,
        contact: {
          name: str(asObj(c.name).formatted_name) ?? '',
          phones: asArr(c.phones)
            .map((p) => str(asObj(p).phone))
            .filter((p): p is string => !!p),
        },
      }));
  }
  if (type === 'button') return [{ ...base, type: 'TEXT', text: str(asObj(m.button).text) ?? '' }];
  if (type === 'interactive') {
    const i = asObj(m.interactive);
    const r = asObj(i.button_reply ?? i.list_reply);
    return [{ ...base, type: 'TEXT', text: str(r.title) ?? '' }];
  }
  return [{ ...base, type: 'TEXT', text: `[${type}]` }];
}

/** `statuses[]`: `sent` e'tiborsiz (SENT yuborish natijasi bilan qo'yilgan). */
export function parseWaStatus(s: Record<string, unknown>): InboundEvent[] {
  const id = str(s.id);
  const st = str(s.status);
  if (!id || !st) return [];
  const at = tsOf(s.timestamp);
  if (st === 'delivered') return [{ kind: 'status', externalId: id, status: 'DELIVERED', at }];
  if (st === 'read') return [{ kind: 'status', externalId: id, status: 'READ', at }];
  if (st !== 'failed') return [];
  const code = Number(asObj(asArr(s.errors)[0]).code);
  if (code === 131047)
    return [
      {
        kind: 'status',
        externalId: id,
        status: 'FAILED',
        at,
        reason: 'WINDOW_EXPIRED',
        detail: 'WA_WINDOW_CLOSED',
      },
    ];
  if (code === 131026)
    return [
      {
        kind: 'status',
        externalId: id,
        status: 'FAILED',
        at,
        reason: 'RECIPIENT_NOT_FOUND',
        detail: 'WA_NOT_ON_WHATSAPP',
      },
    ];
  return [
    {
      kind: 'status',
      externalId: id,
      status: 'FAILED',
      at,
      reason: 'PROVIDER_ERROR',
      detail: `WA_${code || 'ERROR'}`,
    },
  ];
}

/** Inbox bo'lagi: `{ kind: 'message', message, contacts }` yoki `{ kind: 'status', status }`. */
export function parseWaChunk(body: unknown): InboundEvent[] {
  const b = asObj(body);
  if (b.kind === 'status') return parseWaStatus(asObj(b.status));
  return parseWaMessage(asObj(b.message), asArr(b.contacts).map(asObj));
}

// --- Chiquvchi ---

function waError(err: unknown): Extract<SendResult, { ok: false }> {
  if (err instanceof GraphError) {
    if (err.code === 131047)
      return { ok: false, reason: 'WINDOW_EXPIRED', retryable: false, detail: 'WA_WINDOW_CLOSED' };
    if (err.code === 131026)
      return {
        ok: false,
        reason: 'RECIPIENT_NOT_FOUND',
        retryable: false,
        detail: 'WA_NOT_ON_WHATSAPP',
      };
    if (err.code === 131056 || err.code === 130429)
      return { ok: false, reason: 'RATE_LIMITED', retryable: true, detail: `WA_${err.code}` };
  }
  return failOf(err);
}

export async function sendWhatsapp(req: OutboundSendRequest): Promise<SendResult> {
  const cfg = accCfg(req.account);
  const to =
    req.to.identity?.externalId ??
    (req.to.address ? normalizePhone(req.to.address)?.e164.replace(/^\+/, '') : undefined);
  if (!to) return { ok: false, reason: 'NO_ADDRESS', retryable: false };
  if (!cfg.integrationId || !req.account.externalAccountId)
    return { ok: false, reason: 'CHANNEL_DISCONNECTED', retryable: false };
  try {
    if ((await pausedFor(cfg.integrationId)) > 0)
      return { ok: false, reason: 'RATE_LIMITED', retryable: true, detail: 'META_USAGE_PAUSE' };
    const { ctx } = await graphCtxOf(cfg.integrationId);
    const messages: Array<Record<string, unknown>> = [];
    let text = req.text ?? '';
    const t = req.type;
    if (req.file && t !== 'TEXT' && t !== 'LOCATION') {
      if (!cfg.metaAppId) throw new Error('META_APP_MISSING');
      const link = await signMediaUrl(cfg.metaAppId, req.file.id);
      const waType =
        t === 'IMAGE'
          ? 'image'
          : t === 'VIDEO'
            ? 'video'
            : t === 'AUDIO' || t === 'VOICE'
              ? 'audio'
              : t === 'STICKER'
                ? 'sticker'
                : 'document';
      const media: Record<string, unknown> = { link };
      if (waType === 'document') media.filename = req.file.name;
      if (
        text &&
        text.length <= WA_CAPTION_MAX &&
        ['image', 'video', 'document'].includes(waType)
      ) {
        media.caption = text;
        text = '';
      }
      messages.push({ type: waType, [waType]: media });
    }
    if (t === 'LOCATION' && req.location) {
      messages.push({
        type: 'location',
        location: {
          latitude: req.location.lat,
          longitude: req.location.lng,
          ...(req.location.label ? { name: req.location.label } : {}),
        },
      });
    }
    for (const part of text ? splitText(text, WA_TEXT_MAX) : []) {
      messages.push({ type: 'text', text: { body: part, preview_url: false } });
    }
    if (!messages.length) return { ok: false, reason: 'CONTENT_UNSUPPORTED', retryable: false };
    const { whatsappPerSec } = await getSetting('integrations.rateLimits');
    const ids: string[] = [];
    for (const [i, m] of messages.entries()) {
      const wait = await takeToken(`wa-${cfg.integrationId}`, whatsappPerSec);
      if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, 1000)));
      try {
        const r = await graph<{ messages?: Array<{ id?: string }> }>(
          'POST',
          `${req.account.externalAccountId}/messages`,
          ctx,
          {
            body: {
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to,
              ...m,
              ...(i === 0 && req.replyToExternalId
                ? { context: { message_id: req.replyToExternalId } }
                : {}),
            },
          },
        );
        const id = r.messages?.[0]?.id;
        if (id) ids.push(id);
      } catch (err) {
        if (ids.length) return { ...waError(err), retryable: false, ambiguous: true };
        throw err;
      }
    }
    return { ok: true, externalIds: ids, status: 'SENT', at: new Date() };
  } catch (err) {
    return waError(err);
  }
}

export const whatsappAdapter: ChannelAdapter = {
  channel: 'WHATSAPP',
  capabilities: () => whatsappCapabilities(),
  send: sendWhatsapp,
  parseWebhook(req: RawWebhookRequest, _account: ChannelAccountView) {
    return Promise.resolve(parseWaChunk(req.body));
  },
  async fetchMedia(ref, account) {
    const integrationId = accCfg(account).integrationId;
    if (!ref.id || !integrationId) throw new Error('MEDIA_ID_MISSING');
    const { ctx } = await graphCtxOf(integrationId);
    const meta = await graph<{ url?: string; mime_type?: string; file_size?: number }>(
      'GET',
      ref.id,
      ctx,
    );
    if (!meta.url) throw new Error('MEDIA_URL_MISSING');
    const res = await graphRaw(meta.url, ctx);
    return {
      stream: bufferStream(res.body),
      mime: ref.mime ?? meta.mime_type ?? 'application/octet-stream',
      size: res.body.length,
      ...(ref.name ? { name: ref.name } : {}),
    };
  },
};
