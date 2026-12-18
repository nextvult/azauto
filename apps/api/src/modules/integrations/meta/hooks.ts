import type { Channel } from '@azauto/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { openFileStream } from '../../files/files.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { getIntegrationCached } from '../core/integrations.service.js';
import { verifyMetaSignature } from '../core/signature.js';
import { intake, type IntakeChunk } from '../core/webhook.js';
import { appSecretOf, verifyMediaSig, verifyTokenMatches } from './app.service.js';
import { asArr, asObj, str } from './common.js';

/**
 * Meta webhook (9.6.1): `GET /api/hooks/meta/:id` — obuna tekshiruvi, `POST` — imzo
 * (`X-Hub-Signature-256`) → `object` bo'yicha bo'laklash → `WebhookInbox` → darhol `200`.
 * Imzo noto'g'ri yoki yo'q bo'lsa `401` va bazaga hech narsa yozilmaydi.
 */

export const metaHooksRouter = Router();
const h = (fn: RequestHandler): RequestHandler => fn;
const uuid = z.uuid();

export const PROVIDERS = {
  instagram: 'meta-instagram',
  messenger: 'meta-messenger',
  whatsapp: 'meta-whatsapp',
  leadgen: 'meta-leadgen',
} as const;

metaHooksRouter.get(
  '/:id',
  h(async (req, res) => {
    const id = String(req.params.id);
    const q = req.query as Record<string, string | undefined>;
    if (!uuid.safeParse(id).success || q['hub.mode'] !== 'subscribe' || !q['hub.challenge']) {
      res.status(403).end();
      return;
    }
    if (!(await verifyTokenMatches(id, q['hub.verify_token']))) {
      res.status(403).end();
      return;
    }
    res.type('text/plain').send(String(q['hub.challenge']).slice(0, 200));
  }),
);

/** Chiquvchi fayl: Meta yuklab oladi (imzolangan, 1 soat). */
metaHooksRouter.get(
  '/:id/media/:fileId',
  h(async (req, res) => {
    const id = String(req.params.id);
    const fileId = String(req.params.fileId);
    const q = req.query as Record<string, string | undefined>;
    if (
      !uuid.safeParse(id).success ||
      !uuid.safeParse(fileId).success ||
      !(await verifyMediaSig(id, fileId, q.exp, q.sig))
    ) {
      res.status(404).end();
      return;
    }
    const f = await openFileStream(fileId).catch(() => null);
    if (!f) {
      res.status(404).end();
      return;
    }
    res.setHeader('content-type', f.mime);
    res.setHeader('content-length', String(f.size));
    f.body.pipe(res);
  }),
);

type AccountRef = { id: string; integrationId: string | null };

async function accountOf(
  cache: Map<string, AccountRef | null>,
  channel: Channel,
  externalId: string | undefined,
): Promise<AccountRef | null> {
  if (!externalId) return null;
  const key = `${channel}:${externalId}`;
  if (cache.has(key)) return cache.get(key)!;
  const a = await prisma.channelAccount.findFirst({
    where: { channel, externalAccountId: externalId, deletedAt: null, isActive: true },
    select: { id: true, integrationId: true, config: true },
  });
  const ref = a
    ? {
        id: a.id,
        integrationId: a.integrationId ?? str(asObj(a.config).integrationId) ?? null,
      }
    : null;
  cache.set(key, ref);
  return ref;
}

/** `messaging[]` elementining takror kaliti. */
export function messagingKey(item: Record<string, unknown>): string | null {
  const msg = asObj(item.message);
  const mid = str(msg.mid);
  if (mid) return msg.is_deleted === true ? `del-${mid}` : `mid-${mid}`;
  const edit = asObj(item.message_edit);
  if (str(edit.mid)) return `edit-${str(edit.mid)}-${str(edit.num_edit) ?? '0'}`;
  const read = asObj(item.read ?? item.messaging_seen);
  if (Object.keys(read).length) {
    return `read-${str(asObj(item.sender).id)}-${str(read.watermark) ?? str(read.mid) ?? str(item.timestamp)}`;
  }
  const pb = asObj(item.postback);
  if (str(pb.mid)) return `pb-${str(pb.mid)}`;
  return null;
}

function clientIdOf(item: Record<string, unknown>): string | undefined {
  const echo = asObj(item.message).is_echo === true;
  return str(asObj(echo ? item.recipient : item.sender).id);
}

/** Tana → provayder bo'yicha bo'laklar. */
export async function chunksOf(body: Record<string, unknown>) {
  const own = new Set(await getSetting('company.ownChannelIds'));
  const cache = new Map<string, AccountRef | null>();
  const out = new Map<string, { integrationId: string | null; chunks: IntakeChunk[] }>();
  const push = (provider: string, integrationId: string | null, c: IntakeChunk) => {
    const k = `${provider}|${integrationId ?? ''}`;
    const g = out.get(k) ?? { integrationId, chunks: [] };
    g.chunks.push(c);
    out.set(k, g);
  };
  const object = str(body.object);
  for (const entry of asArr(body.entry).map(asObj)) {
    const entryId = str(entry.id);
    if (object === 'instagram' || object === 'page') {
      const channel: Channel = object === 'instagram' ? 'INSTAGRAM' : 'MESSENGER';
      for (const item of asArr(entry.messaging).map(asObj)) {
        const key = messagingKey(item);
        const cid = clientIdOf(item);
        if (!key || (cid && own.has(cid))) continue;
        const acc = await accountOf(cache, channel, entryId);
        if (!acc) continue;
        if (channel === 'INSTAGRAM') {
          push(PROVIDERS.instagram, acc.integrationId, {
            dedupeKey: key,
            groupKey: `${acc.id}:${cid ?? ''}`,
            payload: { accountId: acc.id, kind: 'messaging', item },
          });
        } else {
          push(PROVIDERS.messenger, acc.integrationId, {
            dedupeKey: key,
            groupKey: `${acc.id}:${cid ?? ''}`,
            accountId: acc.id,
            payload: { item },
          });
        }
      }
      for (const ch of asArr(entry.changes).map(asObj)) {
        const value = asObj(ch.value);
        if (object === 'instagram' && ch.field === 'comments') {
          const id = str(value.id);
          const fromId = str(asObj(value.from).id);
          if (!id || (fromId && (own.has(fromId) || fromId === entryId))) continue;
          const acc = await accountOf(cache, 'INSTAGRAM', entryId);
          if (!acc) continue;
          push(PROVIDERS.instagram, acc.integrationId, {
            dedupeKey: `comment-${id}`,
            groupKey: `${acc.id}:${fromId ?? ''}`,
            payload: { accountId: acc.id, kind: 'comment', item: value },
          });
        }
        if (object === 'page' && ch.field === 'leadgen') {
          const leadgenId = str(value.leadgen_id);
          if (!leadgenId) continue;
          const page = await prisma.integration.findFirst({
            where: {
              kind: 'FACEBOOK_PAGE',
              externalId: str(value.page_id) ?? entryId ?? '',
              deletedAt: null,
            },
            select: { id: true },
          });
          push(PROVIDERS.leadgen, page?.id ?? null, {
            dedupeKey: `leadgen-${leadgenId}`,
            payload: { pageId: str(value.page_id) ?? entryId, value },
          });
        }
      }
    } else if (object === 'whatsapp_business_account') {
      for (const ch of asArr(entry.changes).map(asObj)) {
        if (ch.field !== 'messages') continue;
        const value = asObj(ch.value);
        const acc = await accountOf(cache, 'WHATSAPP', str(asObj(value.metadata).phone_number_id));
        if (!acc) continue;
        const contacts = asArr(value.contacts);
        for (const m of asArr(value.messages).map(asObj)) {
          const id = str(m.id);
          if (!id || own.has(str(m.from) ?? '')) continue;
          push(PROVIDERS.whatsapp, acc.integrationId, {
            dedupeKey: `wa-${id}`,
            groupKey: `${acc.id}:${str(m.from) ?? ''}`,
            accountId: acc.id,
            payload: { kind: 'message', message: m, contacts },
          });
        }
        for (const s of asArr(value.statuses).map(asObj)) {
          const id = str(s.id);
          const st = str(s.status);
          if (!id || !st || st === 'sent') continue;
          push(PROVIDERS.whatsapp, acc.integrationId, {
            dedupeKey: `wast-${id}-${st}`,
            accountId: acc.id,
            payload: { kind: 'status', status: s },
          });
        }
      }
    }
  }
  return [...out.entries()].map(([k, g]) => ({ provider: k.split('|')[0]!, ...g }));
}

metaHooksRouter.post(
  '/:id',
  h(async (req, res) => {
    const id = String(req.params.id);
    if (!uuid.safeParse(id).success) {
      res.status(404).end();
      return;
    }
    const row = await getIntegrationCached(id);
    if (!row || row.kind !== 'META_APP') {
      res.status(404).end();
      return;
    }
    const secret = await appSecretOf(id);
    if (!secret || !verifyMetaSignature(req.rawBody, req.get('x-hub-signature-256'), secret)) {
      res.status(401).end();
      return;
    }
    if (req.rawBodyInvalidJson || !req.body || typeof req.body !== 'object') {
      res.status(400).end();
      return;
    }
    const groups = await chunksOf(req.body as Record<string, unknown>);
    let inserted = 0;
    for (const g of groups) {
      const r = await intake(g.provider, g.integrationId, g.chunks);
      inserted += r.inserted.length;
    }
    logger.debug({ metaAppId: id, inserted }, 'meta webhook');
    res.type('text/plain').send('EVENT_RECEIVED');
  }),
);
