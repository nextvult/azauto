import type { ConversationsQuery } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { searchTerm } from '../clients/clientData.js';
import { markNeedsReply } from '../deals/deals.service.js';
import { searchSql } from '../deals/board.service.js';
import { getSetting } from '../settings/settings.service.js';
import { getBasicUsers } from '../users/users.service.js';
import { toConversationRows, type ConversationRow } from './dto.js';
import { getInboxSearchResolvers, getMessageAssistant, getTranscriber } from './hooks.js';
import { checkIntervention } from './interventions.service.js';
import { getPresenceMany } from './presence.js';
import { conversationChanged } from './realtime.js';
import { listTargets } from './targets.js';

/** Inbox ro'yxati (2.5), sonlar, bitta suhbat (2.6.1), o'qilgan/o'qilmagan (2.5.5). */

export const seesAllConversations = (a: Actor) => a.permissions.has('clients.readAll');

// Kursor: (needsReply, lastMessageAt, clientId) — base64url (2.5.2).
function encodeCursor(c: { needsReply: boolean; lastMessageAt: Date; clientId: string }) {
  return Buffer.from(
    JSON.stringify([c.needsReply, c.lastMessageAt.toISOString(), c.clientId]),
  ).toString('base64url');
}
function decodeCursor(s: string): { needsReply: boolean; at: Date; clientId: string } {
  try {
    const [nr, at, id] = JSON.parse(Buffer.from(s, 'base64url').toString()) as [
      boolean,
      string,
      string,
    ];
    const d = new Date(at);
    if (typeof nr !== 'boolean' || Number.isNaN(d.getTime()) || !/^[0-9a-f-]{36}$/.test(id)) {
      throw new Error('bad');
    }
    return { needsReply: nr, at: d, clientId: id };
  } catch {
    throw validationError({ cursor: ['INVALID'] });
  }
}

/** Qidiruv (2.5.3): trigram, telefon oxiri, mijoz raqami, `M1234`, resolver'lar. */
async function searchCondition(q: string | undefined, segment: string): Promise<Prisma.Sql | null> {
  if (!q || q.trim().length < 2) return null;
  const raw = q.trim();
  const parts: Prisma.Sql[] = [];
  const s = searchTerm(raw);
  if (s) {
    const extra: Prisma.Sql[] = [searchSql(s, 'cl')];
    const digits = raw.replace(/[\s()+-]/g, '');
    if (/^\d{1,9}$/.test(digits)) extra.push(Prisma.sql`cl.number = ${Number(digits)}`);
    parts.push(Prisma.sql`c."clientId" IN (SELECT cl.id FROM "Client" cl
      WHERE cl.segment = ${segment}::"Segment" AND cl."deletedAt" IS NULL
        AND (${Prisma.join(extra, ' OR ')}))`);
  }
  const deal = /^m(\d{1,9})$/i.exec(raw);
  if (deal) {
    parts.push(Prisma.sql`c."clientId" IN (SELECT d."clientId" FROM "Deal" d
      WHERE d.number = ${Number(deal[1])})`);
  }
  const ids = new Set<string>();
  for (const r of getInboxSearchResolvers()) for (const id of await r(raw)) ids.add(id);
  if (ids.size) parts.push(Prisma.sql`c."clientId" = ANY(${[...ids]}::uuid[])`);
  if (!parts.length) return Prisma.sql`false`;
  return Prisma.sql`(${Prisma.join(parts, ' OR ')})`;
}

const ORDER = Prisma.sql`c."needsReply" DESC, c."lastMessageAt" DESC, c."clientId" DESC`;

/** `GET /api/v1/conversations` (2.5.2). Operator so'rovi ikki qismga bo'linadi (2.5.6). */
export async function listConversations(actor: Actor, q: ConversationsQuery) {
  const all = seesAllConversations(actor);
  const where: Prisma.Sql[] = [
    Prisma.sql`c.segment = ${actor.segment}::"Segment"`,
    Prisma.sql`NOT c."isDeleted"`,
  ];
  switch (q.filter) {
    case 'UNSORTED':
      where.push(Prisma.sql`c."activeDealStatus" = 'UNSORTED' AND c."ownerId" IS NULL`);
      break;
    case 'NEEDS_REPLY':
      where.push(Prisma.sql`c."needsReply"`);
      break;
    case 'MINE':
      where.push(Prisma.sql`c."ownerId" = ${actor.userId}::uuid`);
      break;
    case 'STARRED':
      where.push(Prisma.sql`EXISTS (SELECT 1 FROM "ClientStar" s
        WHERE s."userId" = ${actor.userId}::uuid AND s."clientId" = c."clientId")`);
      break;
    default:
      break;
  }
  if (all && q.ownerId) {
    where.push(
      q.ownerId === 'none'
        ? Prisma.sql`c."ownerId" IS NULL`
        : Prisma.sql`c."ownerId" = ${q.ownerId}::uuid`,
    );
  }
  if (q.channel) where.push(Prisma.sql`c.channels @> ARRAY[${q.channel}]::"Channel"[]`);
  const search = await searchCondition(q.q, actor.segment);
  if (search) where.push(search);
  if (q.cursor) {
    const cur = decodeCursor(q.cursor);
    where.push(Prisma.sql`(c."needsReply", c."lastMessageAt", c."clientId")
      < (${cur.needsReply}, ${cur.at}, ${cur.clientId}::uuid)`);
  }
  const take = q.limit + 1;
  const base = Prisma.join(where, ' AND ');
  type Key = { clientId: string; needsReply: boolean; lastMessageAt: Date };
  const cols = Prisma.sql`c."clientId", c."needsReply", c."lastMessageAt"`;
  let keys: Key[];
  if (all) {
    keys = await prisma.$queryRaw<Key[]>`
      SELECT ${cols} FROM "Conversation" c WHERE ${base} ORDER BY ${ORDER} LIMIT ${take}`;
  } else {
    // `ownerId = men OR ownerId IS NULL`: har qism o'z indeksidan `limit + 1` qator o'qiydi.
    const mine = q.filter !== 'UNSORTED';
    const free = q.filter !== 'MINE';
    const parts: Prisma.Sql[] = [];
    if (mine) {
      parts.push(Prisma.sql`(SELECT ${cols} FROM "Conversation" c
        WHERE ${base} AND c."ownerId" = ${actor.userId}::uuid ORDER BY ${ORDER} LIMIT ${take})`);
    }
    if (free) {
      parts.push(Prisma.sql`(SELECT ${cols} FROM "Conversation" c
        WHERE ${base} AND c."ownerId" IS NULL ORDER BY ${ORDER} LIMIT ${take})`);
    }
    keys = await prisma.$queryRaw<Key[]>`
      SELECT * FROM (${Prisma.join(parts, ' UNION ALL ')}) c ORDER BY ${ORDER} LIMIT ${take}`;
  }
  const pageKeys = keys.slice(0, q.limit);
  const found = await prisma.conversation.findMany({
    where: { clientId: { in: pageKeys.map((k) => k.clientId) } },
  });
  const byId = new Map(found.map((r) => [r.clientId, r]));
  const items = pageKeys.map((k) => byId.get(k.clientId)).filter((r): r is ConversationRow => !!r);
  const rows = keys;
  const presence = await getPresenceMany(items.map((r) => r.clientId));
  const last = pageKeys.at(-1);
  return {
    items: await toConversationRows(items, { userId: actor.userId, presence }),
    nextCursor: rows.length > q.limit && last ? encodeCursor(last) : null,
  };
}

/** Ko'rish huquqi sharti (operator: o'zi yoki mas'ulsiz). */
function visibility(actor: Actor): Prisma.Sql {
  return seesAllConversations(actor)
    ? Prisma.sql`true`
    : Prisma.sql`("ownerId" = ${actor.userId}::uuid OR "ownerId" IS NULL)`;
}

/** `GET /api/v1/conversations/counts` (2.5.4): qisman indekslardan `COUNT(*)`. */
export async function countConversations(actor: Actor) {
  const seg = Prisma.sql`segment = ${actor.segment}::"Segment" AND NOT "isDeleted"`;
  const vis = visibility(actor);
  const [r] = await prisma.$queryRaw<
    Array<{ needsReply: number; unsorted: number; unread: number }>
  >`
    SELECT
      (SELECT count(*) FROM "Conversation" WHERE ${seg} AND "needsReply" AND ${vis})::int AS "needsReply",
      (SELECT count(*) FROM "Conversation" WHERE ${seg} AND "activeDealStatus" = 'UNSORTED'
        AND "ownerId" IS NULL)::int AS unsorted,
      (SELECT count(*) FROM "Conversation" WHERE ${seg} AND "unreadCount" > 0 AND ${vis})::int AS unread`;
  return r!;
}

/** `getUnreadConversationsCount` (S.3.3, 3-modul badge'i). */
export async function getUnreadConversationsCount(actor: Actor): Promise<number> {
  return (await countConversations(actor)).unread;
}

/** Joriy segmentdagi o'chirilmagan mijoz (2.6.1: aks holda `404 CLIENT_NOT_FOUND`). */
export async function requireVisibleClient(actor: Actor, clientId: string) {
  const c = await prisma.client.findFirst({
    where: { id: clientId, segment: actor.segment, deletedAt: null },
    select: {
      id: true,
      name: true,
      locale: true,
      segment: true,
      isBlocked: true,
      ownerId: true,
      number: true,
      avatarUrl: true,
    },
  });
  if (!c) throw new AppError('CLIENT_NOT_FOUND');
  return c;
}

/** `GET /api/v1/conversations/:clientId` (2.6.1). */
export async function getConversation(actor: Actor, clientId: string) {
  const client = await requireVisibleClient(actor, clientId);
  const [conv, deal, owner, draft, targets, reason, presence] = await Promise.all([
    prisma.conversation.findUnique({ where: { clientId } }),
    prisma.deal.findFirst({
      where: { clientId, status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
      select: {
        id: true,
        number: true,
        status: true,
        stageId: true,
        needsReply: true,
        version: true,
      },
    }),
    client.ownerId ? getBasicUsers([client.ownerId]) : Promise.resolve([]),
    prisma.messageDraft.findUnique({
      where: { userId_clientId: { userId: actor.userId, clientId } },
    }),
    listTargets(client),
    checkIntervention(actor, clientId),
    getPresenceMany([clientId]),
  ]);
  const [row] = conv ? await toConversationRows([conv], { userId: actor.userId, presence }) : [];
  const ownerName = owner[0]?.name ?? null;
  return {
    conversation: row ?? null,
    lastReadAt: conv?.lastReadAt ?? null,
    client: {
      id: client.id,
      number: client.number,
      name: client.name,
      avatarUrl: client.avatarUrl,
      locale: client.locale,
      segment: client.segment,
      isBlocked: client.isBlocked,
    },
    owner: client.ownerId ? { id: client.ownerId, name: ownerName } : null,
    activeDeal: deal,
    compose: {
      targets: targets.targets.map((t) => ({
        key: t.key,
        channel: t.channel,
        accountId: t.account.id,
        accountName: t.account.name,
        identityId: t.identity?.id ?? null,
        address: t.address,
        isNewChat: t.isNewChat,
        window: t.window,
        supports: t.caps.supports,
        maxFileBytes: t.caps.maxFileBytes,
        maxTextLength: t.caps.maxTextLength,
        captionMaxLength: t.caps.captionMaxLength ?? null,
        voiceMimeTypes: t.caps.voiceMimeTypes,
      })),
      defaultTargetKey: targets.defaultKey,
      owner: client.ownerId ? { id: client.ownerId, name: ownerName } : null,
      reason: { required: reason.required, givenToday: reason.givenToday },
      reasons: reason.required ? await getSetting('messages.interventionReasons') : [],
      ai: { available: !!getMessageAssistant() },
      transcriber: { available: !!getTranscriber() },
    },
    draft: draft
      ? {
          mode: draft.mode,
          text: draft.text,
          replyToId: draft.replyToId,
          fileIds: draft.fileIds,
          targetKey: draft.targetKey,
          updatedAt: draft.updatedAt,
        }
      : null,
  };
}

/**
 * `POST /conversations/:clientId/read` (2.5.5): faqat mas'ul (mas'ulsiz bo'lsa istalgan xodim).
 * Boshqa holatda hech narsa o'zgarmaydi.
 */
export async function markRead(actor: Actor, clientId: string): Promise<void> {
  const c = await requireVisibleClient(actor, clientId);
  if (c.ownerId && c.ownerId !== actor.userId) return;
  const r = await prisma.conversation.updateMany({
    where: { clientId },
    data: { unreadCount: 0, lastReadAt: new Date(), lastReadById: actor.userId },
  });
  if (r.count) conversationChanged(undefined, clientId);
}

/** `POST /conversations/:clientId/unread` (2.5.5, manba 2.13). */
export async function markUnread(actor: Actor, clientId: string): Promise<void> {
  await requireVisibleClient(actor, clientId);
  await prisma.$executeRaw`
    UPDATE "Conversation" SET "unreadCount" = GREATEST("unreadCount", 1), "updatedAt" = now()
    WHERE "clientId" = ${clientId}::uuid`;
  await markNeedsReply(clientId);
  conversationChanged(undefined, clientId);
}
