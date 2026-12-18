import { createHash } from 'node:crypto';
import { prisma } from '../../../lib/prisma.js';
import { getQueue, QUEUES } from '../../../lib/queue.js';
import { redis } from '../../../lib/redis.js';
import {
  loadAccount,
  type ChannelAccountView,
  type ChannelAdapter,
  type ChannelCapabilities,
  type InboundEvent,
  type OutboundSendRequest,
  type RawWebhookRequest,
  type SendResult,
} from '../../conversations/channels.js';
import { inboundConfig, processInboundEvent } from '../../conversations/inbound.js';
import { bufferStream } from '../../files/files.service.js';
import { httpRequest } from '../core/http.js';
import type { InboxItem } from '../core/registry.js';
import { graphCtxOf } from './app.service.js';
import { asObj, failOf, str, tsOf } from './common.js';
import { graph } from './graph.js';
import {
  accCfg,
  META_TEXT_MAX,
  messageParts,
  parseMessagingItem,
  sendDirect,
} from './messaging.js';

/** Instagram Direct va izohlar (9.6.4–9.6.6). */

const DAY = 86_400_000;
export const COMMENT_PRIVATE_DAYS = 7;
export const ECHO_AUTO_THRESHOLD = 3;

export function metaCapabilities(account: ChannelAccountView): ChannelCapabilities {
  const human = accCfg(account).humanAgentEnabled === true;
  return {
    writable: true,
    canInitiateByPhone: false,
    replyWindow: { hours: 24, ...(human ? { humanAgentHours: 168 } : {}) },
    maxTextLength: META_TEXT_MAX,
    splitLongText: true,
    supports: {
      image: true,
      video: true,
      audio: true,
      voice: true,
      file: true,
      location: true,
      sticker: false,
      reply: true,
      caption: false,
    },
    voiceMimeTypes: ['audio/mp4', 'audio/m4a', 'audio/aac', 'audio/mpeg'],
    maxFileBytes: 25 * 1024 * 1024,
    receipts: { delivered: false, read: true },
    receivesClientEdits: true,
    deletedContentPolicy: 'HIDE',
    canEditOutbound: false,
  };
}

/** Kiruvchi media: Meta bergan vaqtinchalik CDN havolasi (tokensiz). */
export async function fetchCdnMedia(ref: { url?: string; mime?: string; name?: string }) {
  if (!ref.url) throw new Error('MEDIA_URL_MISSING');
  const res = await httpRequest(
    { method: 'GET', url: ref.url },
    { provider: 'meta', timeoutMs: 60_000 },
  );
  if (res.status >= 400) throw new Error(`MEDIA_HTTP_${res.status}`);
  return {
    stream: bufferStream(res.body),
    mime: ref.mime ?? res.headers['content-type']?.split(';')[0] ?? 'application/octet-stream',
    size: res.body.length,
    ...(ref.name ? { name: ref.name } : {}),
  };
}

// --- Izoh: kiruvchi ---

/** `comments` o'zgarishi → hodisa (o'z izohimiz tashlanadi). */
export function parseComment(
  value: Record<string, unknown>,
  account: ChannelAccountView,
  postUrl?: string | null,
): InboundEvent[] {
  const id = str(value.id);
  const from = asObj(value.from);
  const fromId = str(from.id);
  if (!id || !fromId || fromId === account.externalAccountId) return [];
  const media = asObj(value.media);
  return [
    {
      kind: 'message',
      externalId: id,
      at: value.timestamp ? tsOf(value.timestamp) : new Date(),
      from: {
        externalId: fromId,
        ...(str(from.username)
          ? { username: str(from.username)!, displayName: `@${str(from.username)}` }
          : {}),
      },
      type: 'TEXT',
      text: str(value.text) ?? '',
      payload: {
        igComment: {
          commentId: id,
          ...(postUrl ? { postUrl } : {}),
          ...(str(media.media_product_type) ? { mediaType: str(media.media_product_type)! } : {}),
        },
      },
    },
  ];
}

/** Post havolasi (24 soat kesh). Olinmasa `null` (sandbox, ruxsat yo'q). */
async function permalinkOf(
  integrationId: string,
  mediaId: string | undefined,
): Promise<string | null> {
  if (!mediaId) return null;
  const key = `ig-permalink-${mediaId}`;
  const cached = await redis.get(key);
  if (cached) return cached;
  try {
    const { ctx } = await graphCtxOf(integrationId);
    const r = await graph<{ permalink?: string }>('GET', mediaId, ctx, {
      query: { fields: 'permalink' },
    });
    if (r.permalink) await redis.set(key, r.permalink, 'EX', 86_400);
    return r.permalink ?? null;
  } catch {
    return null;
  }
}

// --- Echo statistikasi: Instagram avtojavobi (9.6.4) ---

export const echoHash = (text: string) =>
  createHash('sha256').update(text.replace(/\s+/g, ' ').trim().toLowerCase()).digest('hex');

/** Echo matnini sanaydi (oxirgi 30 kun); `count > 3` — avtojavob. */
export async function countEcho(integrationId: string, text: string): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "InstagramEchoStat" ("integrationId", "textHash", "count", "lastAt")
    VALUES (${integrationId}::uuid, ${echoHash(text)}, 1, now())
    ON CONFLICT ("integrationId", "textHash") DO UPDATE SET
      "count" = CASE WHEN "InstagramEchoStat"."lastAt" < now() - interval '30 days'
                     THEN 1 ELSE "InstagramEchoStat"."count" + 1 END,
      "lastAt" = now()
    RETURNING "count"`;
  return Number(rows[0]?.count ?? 1);
}

// --- Inbox ishlovchisi (`meta-instagram`) ---

export interface IgInboxPayload {
  accountId: string;
  kind: 'messaging' | 'comment';
  item: Record<string, unknown>;
}

async function identityIdOf(accountId: string, externalId: string) {
  const r = await prisma.clientIdentity.findUnique({
    where: { channel_accountId_externalId: { channel: 'INSTAGRAM', accountId, externalId } },
    select: { id: true },
  });
  return r?.id ?? null;
}

/**
 * Bazaga tegadigan oldindan ishlov (echo statistikasi, izoh havolasi) → 2-modul
 * `processInboundEvent` → `IdentityChannelState` (9.3.3).
 */
export async function handleInstagramInbox(item: InboxItem): Promise<void | 'SKIPPED'> {
  const p = item.payload as IgInboxPayload;
  const account = await loadAccount(p.accountId);
  if (!account || !account.isActive) return 'SKIPPED';
  const integrationId = accCfg(account).integrationId ?? item.integrationId;
  let events: InboundEvent[];
  if (p.kind === 'comment') {
    const mediaId = str(asObj(p.item.media).id);
    const url = integrationId ? await permalinkOf(integrationId, mediaId) : null;
    events = parseComment(p.item, account, url);
  } else {
    events = parseMessagingItem(p.item, account);
  }
  if (!events.length) return 'SKIPPED';
  for (const ev of events) {
    if (ev.kind === 'message' && ev.echo) {
      if (
        integrationId &&
        ev.text &&
        (await countEcho(integrationId, ev.text)) > ECHO_AUTO_THRESHOLD
      ) {
        ev.platformAuto = true;
      }
      if (inboundConfig.echoDelayMs > 0) {
        await getQueue(QUEUES.inbound).add(
          'echo',
          { accountId: account.id, event: { ...ev, at: ev.at.toISOString() } },
          { delay: inboundConfig.echoDelayMs },
        );
        continue;
      }
    }
    const r = await processInboundEvent(account.id, ev);
    if (ev.kind !== 'message' || ev.echo || r.duplicate) continue;
    const identityId = await identityIdOf(account.id, ev.from.externalId);
    if (!identityId) continue;
    const isComment = !!(ev.payload as { igComment?: unknown } | undefined)?.igComment;
    if (isComment) {
      await prisma.identityChannelState.upsert({
        where: { identityId },
        create: { identityId, lastCommentId: ev.externalId, lastCommentAt: ev.at },
        update: { lastCommentId: ev.externalId, lastCommentAt: ev.at },
      });
    } else {
      await prisma.identityChannelState.upsert({
        where: { identityId },
        create: { identityId, dmOpenedAt: ev.at },
        update: { dmOpenedAt: ev.at },
      });
    }
  }
}

// --- Chiquvchi (9.6.6) ---

export async function sendInstagram(req: OutboundSendRequest): Promise<SendResult> {
  const identity = req.to.identity;
  if (!identity)
    return { ok: false, reason: 'NO_ADDRESS', retryable: false, detail: 'IG_NO_IDENTITY' };
  const state = await prisma.identityChannelState.findUnique({
    where: { identityId: identity.id },
  });
  const lastIsComment = !!(req.lastInbound?.payload as { igComment?: unknown } | undefined)
    ?.igComment;
  const pendingComment =
    lastIsComment && state?.lastCommentId && state.commentReplyDoneId !== state.lastCommentId
      ? state
      : null;
  if (!pendingComment) return sendDirect(req, { id: identity.externalId });

  // Izohga javob: AI hech qachon yozmaydi (14.11 qarori).
  if (req.authorType !== 'USER') {
    return {
      ok: false,
      reason: 'IG_COMMENT_AI_FORBIDDEN',
      retryable: false,
      detail: 'IG_COMMENT_AI_FORBIDDEN',
    };
  }
  const commentId = pendingComment.lastCommentId!;
  const dmOpen = !!pendingComment.dmOpenedAt;
  if (!dmOpen) {
    const age = Date.now() - (pendingComment.lastCommentAt?.getTime() ?? 0);
    if (age > COMMENT_PRIVATE_DAYS * DAY) {
      return {
        ok: false,
        reason: 'COMMENT_REPLY_EXPIRED',
        retryable: false,
        detail: 'IG_COMMENT_EXPIRED',
      };
    }
    if (req.type !== 'TEXT' || req.file) {
      return {
        ok: false,
        reason: 'CONTENT_UNSUPPORTED',
        retryable: false,
        detail: 'IG_PRIVATE_REPLY_TEXT_ONLY',
      };
    }
  }
  const cfg = accCfg(req.account);
  if (!cfg.integrationId) return { ok: false, reason: 'CHANNEL_DISCONNECTED', retryable: false };
  let ctx;
  try {
    ctx = (await graphCtxOf(cfg.integrationId)).ctx;
  } catch (err) {
    return failOf(err);
  }

  // 1) Ommaviy javob (`POST /{comment-id}/replies`).
  const ids: string[] = [];
  if (req.text) {
    try {
      const r = await graph<{ id?: string }>('POST', `${commentId}/replies`, ctx, {
        body: { message: req.text.slice(0, 2200) },
      });
      if (r.id) ids.push(r.id);
    } catch (err) {
      const f = failOf(err);
      if (f.retryable || f.ambiguous) return f;
      return {
        ok: false,
        reason: 'COMMENT_REPLY_EXPIRED',
        retryable: false,
        detail: 'IG_COMMENT_UNAVAILABLE',
      };
    }
  }

  // 2) Direct (ochilgan) yoki izohga shaxsiy javob (`recipient.comment_id`).
  const parts = dmOpen
    ? await messageParts(req, cfg.metaAppId).catch(() => [])
    : [{ text: req.text!.slice(0, 1000) }];
  const priv = await sendDirect(
    req,
    dmOpen ? { id: identity.externalId } : { comment_id: commentId },
    {
      ctx,
      parts,
    },
  );
  await prisma.identityChannelState.update({
    where: { identityId: identity.id },
    data: {
      commentReplyDoneId: commentId,
      ...(priv.ok && !dmOpen ? { dmOpenedAt: new Date() } : {}),
    },
  });
  if (priv.ok) return { ...priv, externalIds: [...ids, ...priv.externalIds] };
  if (!ids.length) return priv;
  return {
    ok: true,
    externalIds: ids,
    status: 'SENT',
    at: new Date(),
    warnings: ['IG_COMMENT_ONLY'],
  };
}

export const instagramAdapter: ChannelAdapter = {
  channel: 'INSTAGRAM',
  capabilities: metaCapabilities,
  send: sendInstagram,
  preflight(req) {
    return req.to.identity
      ? { ok: true, warnings: [] }
      : { ok: false, reason: 'NO_ADDRESS', detail: 'IG_NO_IDENTITY' };
  },
  parseWebhook(req: RawWebhookRequest, account: ChannelAccountView) {
    // Instagram `meta-instagram` inbox ishlovchisidan o'tadi; bu yo'l faqat zaxira (sof).
    const b = asObj(req.body);
    return Promise.resolve(
      b.kind === 'comment'
        ? parseComment(asObj(b.item), account)
        : parseMessagingItem(asObj(b.item), account),
    );
  },
  fetchMedia: (ref) => fetchCdnMedia(ref),
};
