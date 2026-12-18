import type {
  Channel,
  MessageAuthorType,
  MessageDirection,
  MessageStatus,
  Segment,
} from '@azauto/shared';
import { AppError, validationError } from '../../lib/errors.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { getAdapter, loadAccounts } from './channels.js';

/** Boshqa modullar uchun o'qish servislari (2.16.3, S.3.3). */

/** `getConversationSummaries` (7-modul). */
export async function getConversationSummaries(clientIds: string[]) {
  const rows = clientIds.length
    ? await prisma.conversation.findMany({ where: { clientId: { in: clientIds } } })
    : [];
  return new Map(
    rows.map((c) => [
      c.clientId,
      {
        clientId: c.clientId,
        lastMessagePreview: c.lastMessagePreview,
        lastMessageAt: c.lastMessageAt,
        lastInboundPreview: c.lastInboundPreview,
        lastInboundChannel: c.lastInboundChannel,
        channel: c.lastMessageChannel ?? c.channels[0] ?? null,
      },
    ]),
  );
}

export interface ConversationState {
  lastInboundAt: Date | null;
  lastInboundByChannel: Partial<Record<Channel, Date>>;
  lastHumanOutboundAt: Date | null;
  lastAiOutboundAt: Date | null;
  lastOutbound: {
    messageId: string;
    at: Date;
    authorType: MessageAuthorType;
    status: MessageStatus | null;
    channel: Channel | null;
    purpose: string | null;
  } | null;
  lastMessageDirection: MessageDirection | null;
}

/** `getConversationState` (6-modul, ommaviy). `FAILED` chiquvchilar hisobga olinmaydi. */
export async function getConversationState(
  clientIds: string[],
): Promise<Map<string, ConversationState>> {
  const out = new Map<string, ConversationState>();
  if (!clientIds.length) return out;
  const [inb, outb, last, convs] = await Promise.all([
    prisma.$queryRaw<Array<{ clientId: string; channel: Channel | null; at: Date }>>`
      SELECT "clientId", channel::text AS channel, max("occurredAt") AS at FROM "Message"
      WHERE "clientId" = ANY(${clientIds}::uuid[]) AND direction = 'IN'
      GROUP BY 1, 2`,
    prisma.$queryRaw<Array<{ clientId: string; human: Date | null; ai: Date | null }>>`
      SELECT "clientId",
        max("occurredAt") FILTER (WHERE "authorType" IN ('USER', 'EXTERNAL')) AS human,
        max("occurredAt") FILTER (WHERE "authorType" = 'AI') AS ai
      FROM "Message"
      WHERE "clientId" = ANY(${clientIds}::uuid[]) AND direction = 'OUT'
        AND status IS DISTINCT FROM 'FAILED'
      GROUP BY 1`,
    prisma.$queryRaw<
      Array<{
        clientId: string;
        id: string;
        at: Date;
        authorType: MessageAuthorType;
        status: MessageStatus | null;
        channel: Channel | null;
        purpose: string | null;
      }>
    >`
      SELECT DISTINCT ON ("clientId") "clientId", id, "occurredAt" AS at,
        "authorType"::text AS "authorType", status::text AS status, channel::text AS channel, purpose
      FROM "Message"
      WHERE "clientId" = ANY(${clientIds}::uuid[]) AND direction = 'OUT'
      ORDER BY "clientId", "occurredAt" DESC, id DESC`,
    prisma.conversation.findMany({
      where: { clientId: { in: clientIds } },
      select: { clientId: true, lastMessageDirection: true },
    }),
  ]);
  const dir = new Map(convs.map((c) => [c.clientId, c.lastMessageDirection]));
  for (const id of clientIds) {
    out.set(id, {
      lastInboundAt: null,
      lastInboundByChannel: {},
      lastHumanOutboundAt: null,
      lastAiOutboundAt: null,
      lastOutbound: null,
      lastMessageDirection: dir.get(id) ?? null,
    });
  }
  for (const r of inb) {
    const s = out.get(r.clientId)!;
    if (r.channel) s.lastInboundByChannel[r.channel] = r.at;
    if (!s.lastInboundAt || r.at > s.lastInboundAt) s.lastInboundAt = r.at;
  }
  for (const r of outb) {
    const s = out.get(r.clientId)!;
    s.lastHumanOutboundAt = r.human;
    s.lastAiOutboundAt = r.ai;
  }
  for (const r of last) {
    out.get(r.clientId)!.lastOutbound = {
      messageId: r.id,
      at: r.at,
      authorType: r.authorType,
      status: r.status,
      channel: r.channel,
      purpose: r.purpose,
    };
  }
  return out;
}

/** `listAwaitingReply` (6, 9): oxirgi xabari `IN` bo'lgan suhbatlar (eng eskisi birinchi). */
export async function listAwaitingReply(input: {
  segment: Segment;
  ownerId?: string | null;
  olderThan?: Date;
  newerThan?: Date;
  limit: number;
  cursor?: string;
}) {
  const where: Prisma.Sql[] = [
    Prisma.sql`segment = ${input.segment}::"Segment"`,
    Prisma.sql`NOT "isDeleted"`,
    Prisma.sql`"lastMessageDirection" = 'IN'`,
  ];
  if (input.ownerId !== undefined) {
    where.push(
      input.ownerId === null
        ? Prisma.sql`"ownerId" IS NULL`
        : Prisma.sql`"ownerId" = ${input.ownerId}::uuid`,
    );
  }
  if (input.olderThan) where.push(Prisma.sql`"lastMessageAt" < ${input.olderThan}`);
  if (input.newerThan) where.push(Prisma.sql`"lastMessageAt" > ${input.newerThan}`);
  if (input.cursor) {
    let at: Date;
    let id: string;
    try {
      [at, id] = (
        JSON.parse(Buffer.from(input.cursor, 'base64url').toString()) as [string, string]
      ).map((v, i) => (i === 0 ? new Date(v) : v)) as [Date, string];
    } catch {
      throw validationError({ cursor: ['INVALID'] });
    }
    where.push(Prisma.sql`("lastMessageAt", "clientId") > (${at}, ${id}::uuid)`);
  }
  const limit = Math.min(Math.max(input.limit, 1), 1000);
  const rows = await prisma.$queryRaw<
    Array<{
      clientId: string;
      ownerId: string | null;
      lastMessageAt: Date;
      lastInboundAt: Date | null;
      needsReply: boolean;
    }>
  >`
    SELECT "clientId", "ownerId", "lastMessageAt", "lastInboundAt", "needsReply" FROM "Conversation"
    WHERE ${Prisma.join(where, ' AND ')}
    ORDER BY "lastMessageAt" ASC, "clientId" ASC LIMIT ${limit + 1}`;
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > limit && last
        ? Buffer.from(JSON.stringify([last.lastMessageAt.toISOString(), last.clientId])).toString(
            'base64url',
          )
        : null,
  };
}

/**
 * `getConversationContext` (2.15.2, 6/9 AI): oxirgi xabarlar. `ADMIN_NOTE` va `HIDE`
 * siyosati bilan o'chirilganlar kirmaydi; fayl `meta`si va transkript matni bilan.
 */
export async function getConversationContext(
  clientId: string,
  o: { limit?: number; includeNotes?: boolean } = {},
) {
  const rows = await prisma.message.findMany({
    where: {
      clientId,
      type: { notIn: o.includeNotes ? ['ADMIN_NOTE'] : ['ADMIN_NOTE', 'NOTE'] },
    },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: Math.min(o.limit ?? 30, 200),
    include: {
      file: { select: { originalName: true, mime: true, kind: true, meta: true } },
      transcript: { select: { status: true, text: true } },
    },
  });
  const accIds = [...new Set(rows.map((r) => r.channelAccountId).filter((x): x is string => !!x))];
  const accs = await loadAccounts(prisma, { ids: accIds });
  const hide = new Set(
    accs
      .filter((a) => getAdapter(a.channel)?.capabilities(a).deletedContentPolicy === 'HIDE')
      .map((a) => a.id),
  );
  return rows
    .filter((r) => !(r.clientDeletedAt && r.channelAccountId && hide.has(r.channelAccountId)))
    .reverse()
    .map((r) => ({
      id: r.id,
      at: r.occurredAt,
      direction: r.direction,
      type: r.type,
      authorType: r.authorType,
      channel: r.channel,
      text: r.text,
      payload: r.payload,
      file: r.file
        ? { name: r.file.originalName, mime: r.file.mime, kind: r.file.kind, meta: r.file.meta }
        : null,
      transcript: r.transcript?.status === 'DONE' ? r.transcript.text : null,
    }));
}

/** `findClientsByPhoneInMessages` (9): profilsiz raqamga yozilgan xabarlar `address` bo'yicha. */
export async function findClientsByPhoneInMessages(
  phoneKey: string,
  since: Date,
  channels: Channel[],
): Promise<string[]> {
  if (!/^\d{4,15}$/.test(phoneKey)) throw validationError({ phoneKey: ['FORMAT'] });
  const rows = await prisma.$queryRaw<Array<{ clientId: string }>>`
    SELECT DISTINCT "clientId" FROM "Message"
    WHERE "createdAt" >= ${since} AND address LIKE ${`%${phoneKey}`}
      AND channel::text = ANY(${channels}::text[])
    LIMIT 100`;
  return rows.map((r) => r.clientId);
}

/** `createdAt` indeks sharti uchun zaxira (pastdagi izoh). */
const CREATED_SKEW_MS = 86_400_000;

/**
 * `listInboundForPenalty` (5-modul jarimasi): mas'ulga kelgan `IN` xabarlar va ularga birinchi
 * javob vaqti. Javob (5.12.6, 5.17.2): har qanday chiquvchi xabar (AI, avtomatik, xodim; ichki
 * izoh va `FORM_SMS` emas) yoki gaplashilgan qo'ng'iroq.
 *
 * Oy `occurredAt` (xabar haqiqatda kelgan vaqt) bo'yicha olinadi — 5-modul oyligi ham shu vaqt
 * bo'yicha filtrlaydi. `createdAt` bo'yicha olinsa, oy chegarasida kechikib yozilgan xabar
 * (`occurredAt` 30-noyabr, `createdAt` 1-dekabr) hech bir oyga tushmasdi. Qo'shimcha
 * `createdAt >= from − 1 kun` sharti `Message_owner_at_receive_idx` (`ownerIdAtReceive, createdAt`)
 * indeksini ishlatish uchun: xabar yozilishdan oldin kelgan bo'ladi (`createdAt ≥ occurredAt`),
 * 1 kun — tashqi platforma soati oldinda bo'lsa zaxira.
 */
export async function listInboundForPenalty(input: { ownerIds: string[]; from: Date; to: Date }) {
  if (!input.ownerIds.length) return [];
  return prisma.$queryRaw<
    Array<{
      messageId: string;
      clientId: string;
      clientName: string;
      ownerIdAtReceive: string;
      receivedAt: Date;
      firstReplyAt: Date | null;
    }>
  >`
    SELECT m.id AS "messageId", m."clientId", c.name AS "clientName",
      m."ownerIdAtReceive", m."occurredAt" AS "receivedAt", r.at AS "firstReplyAt"
    FROM "Message" m
    JOIN "Client" c ON c.id = m."clientId"
    LEFT JOIN LATERAL (
      SELECT o."occurredAt" AS at FROM "Message" o
      WHERE o."clientId" = m."clientId"
        AND ((o.direction = 'OUT' AND o.type NOT IN ('CALL', 'EVENT')
              AND o.status IS DISTINCT FROM 'FAILED' AND o.purpose IS DISTINCT FROM 'FORM_SMS')
          OR (o.type = 'CALL' AND o.payload->>'result' = 'ANSWERED'))
        AND o."occurredAt" >= m."occurredAt"
      ORDER BY o."occurredAt" ASC LIMIT 1) r ON true
    WHERE m.direction = 'IN' AND m."ownerIdAtReceive" = ANY(${input.ownerIds}::uuid[])
      AND m."occurredAt" >= ${input.from} AND m."occurredAt" < ${input.to}
      AND m."createdAt" >= ${new Date(input.from.getTime() - CREATED_SKEW_MS)}
      AND m.type NOT IN ('CALL', 'EVENT')
    ORDER BY m."occurredAt" ASC, m.id ASC`;
}

export function assertFound<T>(v: T | null | undefined, code: 'MESSAGE_NOT_FOUND'): T {
  if (!v) throw new AppError(code);
  return v;
}
