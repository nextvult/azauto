import type { Channel } from '@azauto/shared';
import type {
  ChannelAccountView,
  InboundEvent,
  OutboundSendRequest,
  SendResult,
} from '../../conversations/channels.js';
import { getSetting } from '../../settings/settings.service.js';
import { pausedFor, takeToken } from '../core/rateLimit.js';
import { graphCtxOf, signMediaUrl } from './app.service.js';
import {
  asArr,
  asObj,
  attachmentTypeOf,
  failOf,
  mapLink,
  messageTypeOf,
  splitText,
  str,
  tsOf,
} from './common.js';
import { graph, type GraphCtx } from './graph.js';

/**
 * Messenger va Instagram Direct'ning umumiy `messaging` formati (9.6.4, 9.7): kiruvchi
 * hodisalarni `InboundEvent`ga aylantirish (sof funksiya) va Send API orqali yuborish.
 */

export const META_TEXT_MAX = 900;

/** Akkaunt config'i (ulanganda yoziladi). */
export interface MetaAccountConfig {
  integrationId?: string;
  metaAppId?: string | null;
  appId?: string | null;
  humanAgentEnabled?: boolean;
  commentLeadSourceId?: string;
  [k: string]: unknown;
}
export const accCfg = (a: ChannelAccountView) => a.config as MetaAccountConfig;

/**
 * Bitta `messaging[]` elementi → hodisalar. O'z ilovamiz echo'si (`app_id` = bizniki)
 * tashlanadi: CRM o'zi yuborgan xabarni allaqachon yozgan (2.10.4).
 */
export function parseMessagingItem(
  item: Record<string, unknown>,
  account: ChannelAccountView,
): InboundEvent[] {
  const cfg = accCfg(account);
  const sender = str(asObj(item.sender).id);
  const recipient = str(asObj(item.recipient).id);
  const at = tsOf(item.timestamp);
  const own = account.externalAccountId;

  const edit = asObj(item.message_edit);
  if (str(edit.mid)) {
    return [{ kind: 'edited', externalId: str(edit.mid)!, text: str(edit.text) ?? '', at }];
  }
  const read = asObj(item.read ?? item.messaging_seen);
  if (Object.keys(read).length && sender && sender !== own) {
    return [{ kind: 'readUpTo', from: { externalId: sender }, at }];
  }

  const msg = asObj(item.message);
  const postback = asObj(item.postback);
  const mid = str(msg.mid) ?? str(postback.mid);
  if (!mid) return [];
  if (msg.is_deleted === true) return [{ kind: 'deleted', externalId: mid, at }];

  const isEcho = msg.is_echo === true;
  if (isEcho && cfg.appId && str(msg.app_id) === String(cfg.appId)) return [];
  const clientId = isEcho ? recipient : sender;
  if (!clientId || clientId === own) return [];

  const base = {
    kind: 'message' as const,
    at,
    from: { externalId: clientId },
    ...(isEcho ? { echo: {} } : {}),
  };
  const replyTo = asObj(msg.reply_to);
  const story = asObj(replyTo.story);
  const payload: Record<string, unknown> = {};
  if (str(story.url)) payload.storyReply = { storyUrl: str(story.url) };
  const ref = asObj(msg.referral);
  const ads = asObj(ref.ads_context_data);
  const product = asObj(ref.product);
  if (Object.keys(ads).length || str(ref.ad_id) || Object.keys(product).length) {
    const title = str(ads.ad_title) ?? str(product.id);
    const imageUrl = str(ads.photo_url) ?? str(ads.video_url);
    payload.adCard = {
      ...(title ? { title } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(str(ref.source_url) ? { url: str(ref.source_url) } : {}),
    };
  }
  const common = {
    ...(str(replyTo.mid) ? { replyToExternalId: str(replyTo.mid)! } : {}),
    ...(Object.keys(payload).length ? { payload } : {}),
  };

  const events: InboundEvent[] = [];
  const text = str(msg.text) ?? str(postback.title);
  const atts = asArr(msg.attachments).map(asObj);
  if (text || !atts.length) {
    events.push({ ...base, ...common, externalId: mid, type: 'TEXT', text: text ?? '' });
  }
  atts.forEach((a, i) => {
    const externalId = events.length || i ? `${mid}#${i}` : mid;
    const p = asObj(a.payload);
    const type = messageTypeOf(str(a.type));
    if (type === 'LOCATION') {
      const c = asObj(p.coordinates);
      const lat = Number(c.lat);
      const lng = Number(c.long);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        events.push({ ...base, ...common, externalId, type, location: { lat, lng } });
      }
      return;
    }
    const url = str(p.url);
    if (!url) {
      // Havolasiz ilova (masalan o'chirilgan story) — matn sifatida.
      events.push({
        ...base,
        ...common,
        externalId,
        type: 'TEXT',
        text: str(p.title) ?? `[${str(a.type) ?? 'fayl'}]`,
      });
      return;
    }
    events.push({
      ...base,
      ...common,
      externalId,
      type,
      media: { url, ...(str(p.title) ? { name: str(p.title)! } : {}) },
      ...(atts.length > 1 ? { albumId: mid } : {}),
    });
  });
  return events;
}

// --- Yuborish ---

async function waitChatToken(accountId: string, recipientKey: string) {
  const { metaPerChatPerSec } = await getSetting('integrations.rateLimits');
  for (let i = 0; i < 5; i++) {
    const wait = await takeToken(`meta-chat-${accountId}-${recipientKey}`, metaPerChatPerSec);
    if (wait <= 0) return;
    await new Promise((r) => setTimeout(r, Math.min(wait, 1500)));
  }
}

export type Recipient = { id: string } | { comment_id: string };

/** Bitta Send API so'rovi → `message_id`. */
export async function sendApi(
  ctx: GraphCtx,
  senderId: string,
  recipient: Recipient,
  message: Record<string, unknown>,
  o: { humanAgent?: boolean; replyToMid?: string | undefined } = {},
): Promise<string> {
  const r = await graph<{ message_id?: string }>('POST', `${senderId}/messages`, ctx, {
    body: {
      recipient,
      messaging_type: o.humanAgent ? 'MESSAGE_TAG' : 'RESPONSE',
      ...(o.humanAgent ? { tag: 'HUMAN_AGENT' } : {}),
      message,
      ...(o.replyToMid ? { reply_to: { mid: o.replyToMid } } : {}),
    },
  });
  return r.message_id ?? '';
}

/** Xabar qismlari: matn bo'laklari, fayl, lokatsiya havolasi. */
export async function messageParts(
  req: OutboundSendRequest,
  metaAppId: string | null | undefined,
): Promise<Array<Record<string, unknown>>> {
  const parts: Array<Record<string, unknown>> = [];
  if (req.type === 'LOCATION' && req.location) {
    parts.push({ text: mapLink(req.location.lat, req.location.lng, req.location.label) });
  }
  const att = attachmentTypeOf(req.type);
  if (att && req.file) {
    if (!metaAppId) throw new Error('META_APP_MISSING');
    parts.push({
      attachment: {
        type: att,
        payload: { url: await signMediaUrl(metaAppId, req.file.id), is_reusable: false },
      },
    });
  }
  if (req.text) for (const t of splitText(req.text, META_TEXT_MAX)) parts.push({ text: t });
  return parts;
}

/** Direct / Messenger'ga oddiy yuborish (`STANDARD` yoki `HUMAN_AGENT`). */
export async function sendDirect(
  req: OutboundSendRequest,
  recipient: Recipient,
  o: { ctx?: GraphCtx; parts?: Array<Record<string, unknown>> } = {},
): Promise<SendResult> {
  const cfg = accCfg(req.account);
  try {
    if (!cfg.integrationId || !req.account.externalAccountId) {
      return { ok: false, reason: 'CHANNEL_DISCONNECTED', retryable: false };
    }
    if ((await pausedFor(cfg.integrationId)) > 0) {
      return { ok: false, reason: 'RATE_LIMITED', retryable: true, detail: 'META_USAGE_PAUSE' };
    }
    const ctx = o.ctx ?? (await graphCtxOf(cfg.integrationId)).ctx;
    const parts = o.parts ?? (await messageParts(req, cfg.metaAppId));
    if (!parts.length) return { ok: false, reason: 'CONTENT_UNSUPPORTED', retryable: false };
    const ids: string[] = [];
    const key = 'id' in recipient ? recipient.id : recipient.comment_id;
    for (const [i, message] of parts.entries()) {
      await waitChatToken(req.account.id, key);
      try {
        ids.push(
          await sendApi(ctx, req.account.externalAccountId, recipient, message, {
            humanAgent: req.humanAgent,
            replyToMid: i === 0 ? req.replyToExternalId : undefined,
          }),
        );
      } catch (err) {
        // Birinchi qism ketgandan keyingi xato: qayta yuborilsa takror bo'ladi.
        if (ids.length) return { ...failOf(err), retryable: false, ambiguous: true };
        throw err;
      }
    }
    return { ok: true, externalIds: ids.filter(Boolean), status: 'SENT', at: new Date() };
  } catch (err) {
    return failOf(err);
  }
}

export const channelOfObject = (object: string): Channel | null =>
  object === 'instagram'
    ? 'INSTAGRAM'
    : object === 'page'
      ? 'MESSENGER'
      : object === 'whatsapp_business_account'
        ? 'WHATSAPP'
        : null;
