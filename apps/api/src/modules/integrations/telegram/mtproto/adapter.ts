import { createReadStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { normalizePhone } from '@azauto/shared';
import { logger } from '../../../../lib/logger.js';
import { prisma } from '../../../../lib/prisma.js';
import { redis } from '../../../../lib/redis.js';
import { attachIdentity } from '../../../clients/clients.service.js';
import type {
  ChannelAdapter,
  ChannelCapabilities,
  OutboundSendRequest,
  SendResult,
  StickerItem,
} from '../../../conversations/channels.js';
import { getSetting } from '../../../settings/settings.service.js';
import { findIntegration } from '../../core/integrations.service.js';
import { pausedFor, takeTokens } from '../../core/rateLimit.js';
import { splitText } from '../botApi.js';
import { TG_MAX_CAPTION, TG_MAX_TEXT } from '../business.js';
import { LOGGED_OUT_CODES } from './client.js';
import { randomIdOf, rpc, tgConfig, type OutPart } from './shared.js';

/**
 * `TELEGRAM` kanal adapteri (9.5, MTProto). Tarmoq chaqiruvi `tg-worker`da: adapter ishni
 * `tg.out` navbatiga qo'yadi va natijani kutadi (raqam ochiq bo'lgan jarayon bajaradi).
 * `random_id` `messageId`dan hosil qilinadi — timeout'dan keyingi qayta yuborish mijozga ikkinchi
 * nusxa bermaydi (9.5.5).
 */

export const TG_ACCOUNT_CAPS: ChannelCapabilities = {
  writable: true,
  canInitiateByPhone: true,
  replyWindow: null,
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
  maxFileBytes: 2000 * 1024 * 1024,
  receipts: { delivered: false, read: true },
  receivesClientEdits: true,
  deletedContentPolicy: 'MARK',
  canEditOutbound: false,
};

const fail = (
  reason: Extract<SendResult, { ok: false }>['reason'],
  retryable: boolean,
  detail?: string,
  ambiguous = false,
): SendResult => ({
  ok: false,
  reason,
  retryable,
  ...(ambiguous ? { ambiguous: true } : {}),
  ...(detail ? { detail } : {}),
});

/** `tg-worker` xato kodi → `SendResult` (9.2.4, 9.5.6). */
export function sendFailOf(code: string, seconds?: number | null): SendResult {
  if (
    code === 'TG_NOT_FOUND' ||
    /PRIVACY|USER_IS_BLOCKED|INPUT_USER_DEACTIVATED|PEER_ID_INVALID|PHONE_NOT_OCCUPIED/.test(code)
  )
    return fail('RECIPIENT_NOT_FOUND', false, 'TG_NOT_FOUND');
  if (code === 'FLOOD_WAIT') return fail('RATE_LIMITED', true, `TG_FLOOD_WAIT_${seconds ?? 0}`);
  if (code === 'UNCONFIRMED') return fail('NETWORK_ERROR', false, 'UNCONFIRMED', true);
  if (code === 'TOO_OLD') return fail('PROVIDER_ERROR', false, 'TOO_OLD');
  if (code === 'NO_ADDRESS') return fail('NO_ADDRESS', false);
  if (LOGGED_OUT_CODES.has(code))
    return fail('CHANNEL_DISCONNECTED', false, 'TG_ACCOUNT_LOGGED_OUT');
  if (/MEDIA|FILE|PHOTO|DOCUMENT/.test(code)) return fail('CONTENT_UNSUPPORTED', false, code);
  if (/TIMEOUT|NETWORK|CONNECTION/.test(code)) return fail('NETWORK_ERROR', false, code, true);
  return fail('PROVIDER_ERROR', false, code);
}

function fileKindOf(t: OutboundSendRequest['type']): OutPart['fileKind'] | null {
  switch (t) {
    case 'IMAGE':
    case 'VIDEO':
    case 'AUDIO':
    case 'VOICE':
    case 'FILE':
      return t;
    default:
      return null;
  }
}

/** Stiker ID: `{id}:{accessHash}:{fileReference(base64url)}` (`listStickers` beradi). */
function parseSticker(v: string | undefined) {
  const [id, accessHash, fileReference] = (v ?? '').split(':');
  return id && accessHash && fileReference !== undefined ? { id, accessHash, fileReference } : null;
}

/** Xabar → `tg.out` qismlari (matn 4096 dan, sarlavha 1024 dan bo'linadi). */
export function buildParts(req: OutboundSendRequest): OutPart[] | null {
  const replyToMsgId = req.replyToExternalId ? Number(req.replyToExternalId.split(':')[1]) : null;
  const reply = replyToMsgId && Number.isFinite(replyToMsgId) ? { replyToMsgId } : {};
  const parts: Array<Omit<OutPart, 'randomId'>> = [];
  const text = req.text?.trim() ?? '';
  const kind = fileKindOf(req.type);
  if (req.type === 'LOCATION') {
    if (!req.location) return null;
    parts.push({ location: { lat: req.location.lat, lng: req.location.lng }, ...reply });
  } else if (req.type === 'STICKER') {
    const st = parseSticker(req.sticker?.externalStickerId);
    if (!st) return null;
    parts.push({ sticker: st, ...reply });
  } else if (kind) {
    if (!req.file) return null;
    const [caption, ...rest] = text ? splitText(text, TG_MAX_CAPTION) : [];
    parts.push({
      fileId: req.file.id,
      fileKind: kind,
      ...(caption ? { text: caption } : {}),
      ...reply,
    });
    for (const t of rest.length ? splitText(rest.join('\n'), TG_MAX_TEXT) : [])
      parts.push({ text: t });
  } else {
    if (!text) return null;
    splitText(text, TG_MAX_TEXT).forEach((t, i) =>
      parts.push({ text: t, ...(i === 0 ? reply : {}) }),
    );
  }
  return parts.map((p, i) => ({ ...p, randomId: randomIdOf(req.messageId, i) }));
}

/** Raqam bo'yicha topilgan Telegram profili mijozga bog'lanadi (9.5.6, 1-modul `attachIdentity`). */
async function attachResolved(
  req: OutboundSendRequest,
  user: {
    id: string;
    username?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  },
) {
  const m = await prisma.message.findUnique({
    where: { id: req.messageId },
    select: { clientId: true },
  });
  if (!m) return;
  const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ') || null;
  await attachIdentity(m.clientId, {
    channel: 'TELEGRAM',
    accountId: req.account.id,
    externalId: user.id,
    username: user.username ?? null,
    displayName,
  }).catch((err: unknown) =>
    logger.warn({ err, messageId: req.messageId }, "Telegram profili mijozga bog'lanmadi"),
  );
}

async function rateWait(integrationId: string, peerKey: string): Promise<number> {
  const rl = await getSetting('integrations.rateLimits');
  return takeTokens([
    { key: `tgacc:${integrationId}`, perSec: rl.telegramAccountPerSec },
    { key: `tgacc:${integrationId}:${peerKey}`, perSec: rl.telegramPerChatPerSec },
  ]);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const STICKER_TTL_SEC = 3600;

export const telegramAccountAdapter: ChannelAdapter = {
  channel: 'TELEGRAM',
  capabilities: () => TG_ACCOUNT_CAPS,

  preflight(req) {
    if (!req.to.identity && !req.to.address) return { ok: false, reason: 'NO_ADDRESS' };
    if (!buildParts(req)) return { ok: false, reason: 'CONTENT_UNSUPPORTED' };
    return { ok: true, warnings: [], mode: req.to.identity ? 'STANDARD' : 'BY_PHONE' };
  },

  async send(req): Promise<SendResult> {
    const integrationId = req.account.config.integrationId as string | undefined;
    const row = integrationId ? await findIntegration(integrationId) : null;
    if (!row || row.kind !== 'TELEGRAM_ACCOUNT') return fail('CHANNEL_DISCONNECTED', false);
    if (row.status === 'LOGGED_OUT')
      return fail('CHANNEL_DISCONNECTED', false, 'TG_ACCOUNT_LOGGED_OUT');
    if (row.status !== 'CONNECTED') return fail('CHANNEL_DISCONNECTED', false, row.status);
    const parts = buildParts(req);
    if (!parts) return fail('CONTENT_UNSUPPORTED', false);
    const identity = req.to.identity;
    const phone = identity ? null : (normalizePhone(req.to.address ?? '')?.e164 ?? null);
    if (!identity && !phone) return fail('NO_ADDRESS', false);
    if ((await pausedFor(row.id)) > 0) return fail('RATE_LIMITED', true, 'paused');
    const wait = await rateWait(row.id, identity?.externalId ?? phone!);
    if (wait > 3000) return fail('RATE_LIMITED', true, 'rate');
    if (wait > 0) await sleep(wait);

    const created = await prisma.message.findUnique({
      where: { id: req.messageId },
      select: { createdAt: true },
    });
    const r = await rpc(
      row.id,
      {
        op: 'send',
        messageId: req.messageId,
        createdAt: (created?.createdAt ?? new Date()).toISOString(),
        peer: identity ? { userId: identity.externalId, username: identity.username } : null,
        phone,
        parts,
      },
      tgConfig.sendTimeoutMs,
    );
    // `tg-worker` ishlamayapti: so'rov ketmagan, qayta urinish xavfsiz.
    if (r === 'OFFLINE') return fail('NETWORK_ERROR', true, 'TG_WORKER_OFFLINE');
    // Javob kelmadi: tasdiqlanmagan (2-modul `FAILED UNCONFIRMED`, 9.5.5 bo'yicha qayta yuboriladi).
    if (r === 'TIMEOUT') return fail('NETWORK_ERROR', false, 'timeout', true);
    if (!r.ok) return sendFailOf(r.code, r.seconds);
    if (r.resolved) await attachResolved(req, r.resolved);
    return {
      ok: true,
      externalIds: r.ids.map((id) => `${r.peerId}:${id}`),
      status: 'SENT',
    };
  },

  async fetchMedia(ref, account) {
    const integrationId = account.config.integrationId as string;
    const [peerId, msgId] = (ref.id ?? '').split(':');
    if (!peerId || !msgId) throw new Error("TG media ID noto'g'ri");
    const r = await rpc(
      integrationId,
      { op: 'download', peer: { userId: peerId }, messageId: Number(msgId) },
      tgConfig.rpcTimeoutMs,
    );
    if (r === 'OFFLINE' || r === 'TIMEOUT') throw new Error(`TG media yuklanmadi: ${r}`);
    const stream = createReadStream(r.path);
    stream.on('close', () => void rm(r.path, { force: true }));
    return {
      stream,
      size: r.size,
      ...(ref.mime ? { mime: ref.mime } : {}),
      ...(ref.name ? { name: ref.name } : {}),
    };
  },

  async listStickers(account) {
    const integrationId = account.config.integrationId as string;
    const key = `tg:stickers:${integrationId}`;
    const hit = await redis.get(key);
    if (hit) return JSON.parse(hit) as StickerItem[];
    const r = await rpc(integrationId, { op: 'stickers' }, tgConfig.rpcTimeoutMs);
    if (r === 'OFFLINE' || r === 'TIMEOUT') return [];
    const items: StickerItem[] = r.items.map((s) => ({
      externalStickerId: `${s.id}:${s.accessHash}:${s.fileReference}`,
      ...(s.emoji ? { emoji: s.emoji } : {}),
    }));
    await redis.set(key, JSON.stringify(items), 'EX', STICKER_TTL_SEC);
    return items;
  },
};
