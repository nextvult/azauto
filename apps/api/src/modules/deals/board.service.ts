import type { BoardColumnQuery, BoardQuery, DealStatus, Segment } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { searchTerm } from '../clients/clientData.js';
import { seesAll } from '../clients/clients.service.js';
import { listStages } from '../pipeline/pipeline.service.js';

/** Savdo doskasi (1.6) va «Yangi kelganlar» navbati (1.9.1). */

export const BOARD_PAGE = 20;
export const ACTIVE_DAYS = 30;

interface Scope {
  segment: Segment;
  ownerId: string | null;
  search: ReturnType<typeof searchTerm>;
  noTask: boolean;
}

function scopeOf(actor: Actor, q: BoardQuery): Scope {
  // 1.5: operator doskada faqat o'z mijozlarini ko'radi; admin — mas'ul filtri bilan.
  const ownerId = seesAll(actor) ? (q.ownerId ?? null) : actor.userId;
  return { segment: actor.segment, ownerId, search: searchTerm(q.q), noTask: !!q.noTask };
}

/** Mijoz va murojaat filtrlari (doska ustunlari uchun umumiy). */
function filters(s: Scope): Prisma.Sql {
  const parts: Prisma.Sql[] = [
    Prisma.sql`d.segment = ${s.segment}::"Segment"`,
    Prisma.sql`c."deletedAt" IS NULL`,
  ];
  if (s.ownerId) parts.push(Prisma.sql`c."ownerId" = ${s.ownerId}::uuid`);
  if (s.noTask) parts.push(Prisma.sql`d."primaryTaskId" IS NULL`);
  if (s.search) parts.push(searchSql(s.search));
  return Prisma.join(parts, ' AND ');
}

/** 1.13.2: trigram (`searchText`) va raqam oxiri bo'yicha telefon. */
export function searchSql(search: NonNullable<Scope['search']>, alias = 'c'): Prisma.Sql {
  const a = Prisma.raw(alias);
  const like = `%${search.text}%`;
  if (!search.digits) return Prisma.sql`${a}."searchText" LIKE ${like}`;
  return Prisma.sql`(${a}."searchText" LIKE ${like} OR EXISTS (
    SELECT 1 FROM "ClientPhone" p
    WHERE p."clientId" = ${a}.id AND p."isActive" AND p.key LIKE ${`%${search.digits}`}))`;
}

interface CardRow {
  dealId: string;
  number: number;
  clientId: string;
  clientName: string;
  amount: string | null;
  needsReply: boolean;
  lastInboundText: string | null;
  channel: string | null;
  lastInboundAt: Date | null;
  primaryTaskId: string | null;
  primaryTaskDueAt: Date | null;
  lastActivityAt: Date;
  version: number;
  status: DealStatus;
  stageId: string | null;
  col?: string;
}

const CARD_COLUMNS = Prisma.sql`
  d.id AS "dealId", d.number, d."clientId", c.name AS "clientName", d.amount::text AS amount,
  d."needsReply", c."lastInboundPreview" AS "lastInboundText",
  COALESCE(
    c."lastInboundChannel"::text,
    (SELECT i.channel::text FROM "ClientIdentity" i
      WHERE i."clientId" = c.id AND i.channel <> 'PHONE' ORDER BY i."createdAt" LIMIT 1),
    (SELECT CASE WHEN ls.type = 'FORM' THEN 'FORM' ELSE ls.channel::text END
      FROM "LeadSource" ls WHERE ls.id = c."leadSourceId")
  ) AS channel,
  c."lastInboundAt", d."primaryTaskId", d."primaryTaskDueAt", d."lastActivityAt", d.version,
  d.status, d."stageId"`;

function card(r: CardRow, now: number) {
  return {
    dealId: r.dealId,
    number: r.number,
    clientId: r.clientId,
    clientName: r.clientName,
    amount: r.amount,
    needsReply: r.needsReply,
    lastInboundText: r.lastInboundText,
    channel: r.channel,
    lastInboundAt: r.lastInboundAt,
    lastActivityAt: r.lastActivityAt,
    // 3-modul ulanguncha `null` (1.6.4).
    primaryTask: r.primaryTaskId
      ? {
          dueAt: r.primaryTaskDueAt,
          isOverdue: !!r.primaryTaskDueAt && r.primaryTaskDueAt.getTime() < now,
        }
      : null,
    version: r.version,
  };
}

// --- Kursor: (lastActivityAt, id) ---

function encodeCursor(r: { lastActivityAt: Date; dealId: string }): string {
  return Buffer.from(JSON.stringify([r.lastActivityAt.toISOString(), r.dealId])).toString(
    'base64url',
  );
}

function decodeCursor(c: string): { at: Date; id: string } {
  try {
    const [at, id] = JSON.parse(Buffer.from(c, 'base64url').toString()) as [string, string];
    const d = new Date(at);
    if (Number.isNaN(d.getTime()) || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('bad');
    return { at: d, id };
  } catch {
    throw validationError({ cursor: ['INVALID'] });
  }
}

function page(rows: CardRow[], limit: number, now: number) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items: items.map((r) => card(r, now)),
    nextCursor: rows.length > limit && last ? encodeCursor(last) : null,
  };
}

// --- Doska ---

interface AggRow {
  status: DealStatus;
  stageId: string | null;
  fresh: number;
  old: number;
  sum: string;
  noTask: number;
}

export async function getBoard(actor: Actor, q: BoardQuery) {
  const s = scopeOf(actor, q);
  const now = Date.now();
  const since = new Date(now - ACTIVE_DAYS * 86_400_000);
  const statuses = q.includeClosed ? ['OPEN', 'WON', 'LOST'] : ['OPEN'];
  const statusList = Prisma.join(statuses.map((x) => Prisma.sql`${x}::"DealStatus"`));
  const where = filters(s);

  const stages = await listStages(s.segment);
  const stageIds = stages.map((x) => x.id);

  // 1.6.5: hamma ustun sonlari va summalari bitta GROUP BY bilan.
  const aggQ = prisma.$queryRaw<AggRow[]>`
    SELECT d.status, d."stageId",
      count(*) FILTER (WHERE d."lastActivityAt" >= ${since})::int AS fresh,
      count(*) FILTER (WHERE d."lastActivityAt" < ${since})::int AS old,
      COALESCE(sum(COALESCE(d."wonAmount", d.amount))
        FILTER (WHERE d."lastActivityAt" >= ${since}), 0)::text AS sum,
      count(*) FILTER (WHERE d."primaryTaskId" IS NULL)::int AS "noTask"
    FROM "Deal" d JOIN "Client" c ON c.id = d."clientId"
    WHERE ${where} AND d.status IN (${statusList})
    GROUP BY d.status, d."stageId"`;

  // «Yangi kelganlar» hammaga ko'rinadi (mas'ulsizlar), mas'ul filtrisiz.
  const unsortedQ = prisma.$queryRaw<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM "Deal" d JOIN "Client" c ON c.id = d."clientId"
    WHERE d.segment = ${s.segment}::"Segment" AND d.status = 'UNSORTED'
      AND c."deletedAt" IS NULL AND c."ownerId" IS NULL`;

  // Har ustundan 20 tadan: LATERAL bilan bitta so'rov, indeks (segment, status, stageId, lastActivityAt).
  const itemsQ = stageIds.length
    ? prisma.$queryRaw<CardRow[]>`
      SELECT st.id::text AS col, x.* FROM unnest(${stageIds}::uuid[]) AS st(id)
      CROSS JOIN LATERAL (
        SELECT ${CARD_COLUMNS}
        FROM "Deal" d JOIN "Client" c ON c.id = d."clientId"
        WHERE ${where} AND d.status = 'OPEN' AND d."stageId" = st.id
          AND d."lastActivityAt" >= ${since}
        ORDER BY d."lastActivityAt" DESC, d.id DESC
        LIMIT ${BOARD_PAGE + 1}
      ) x`
    : Promise.resolve([] as CardRow[]);

  const closedQ = q.includeClosed
    ? prisma.$queryRaw<CardRow[]>`
      SELECT st.s AS col, x.* FROM unnest(ARRAY['WON', 'LOST']) AS st(s)
      CROSS JOIN LATERAL (
        SELECT ${CARD_COLUMNS}
        FROM "Deal" d JOIN "Client" c ON c.id = d."clientId"
        WHERE ${where} AND d.status = st.s::"DealStatus" AND d."lastActivityAt" >= ${since}
        ORDER BY d."lastActivityAt" DESC, d.id DESC
        LIMIT ${BOARD_PAGE + 1}
      ) x`
    : Promise.resolve([] as CardRow[]);

  const [agg, unsorted, items, closed] = await Promise.all([aggQ, unsortedQ, itemsQ, closedQ]);

  const byCol = new Map<string, CardRow[]>();
  for (const r of [...items, ...closed]) {
    const list = byCol.get(r.col!) ?? [];
    list.push(r);
    byCol.set(r.col!, list);
  }
  const aggOf = (status: DealStatus, stageId: string | null) =>
    agg.filter((a) => a.status === status && (stageId === null || a.stageId === stageId));
  const block = (col: string, rows: AggRow[]) => {
    const p = page(byCol.get(col) ?? [], BOARD_PAGE, now);
    return {
      count: rows.reduce((n, a) => n + a.fresh, 0),
      sumUzs: rows
        .reduce((n, a) => n.add(new Prisma.Decimal(a.sum)), new Prisma.Decimal(0))
        .toFixed(2),
      oldCount: rows.reduce((n, a) => n + a.old, 0),
      ...p,
    };
  };

  const result: Record<string, unknown> = {
    stages: stages.map((st) => ({ stageId: st.id, ...block(st.id, aggOf('OPEN', st.id)) })),
    unsortedCount: unsorted[0]?.n ?? 0,
    noTaskCount: aggOf('OPEN', null).reduce((n, a) => n + a.noTask, 0),
  };
  if (q.includeClosed) {
    const won = block('WON', aggOf('WON', null));
    const lost = block('LOST', aggOf('LOST', null));
    result.won = won;
    result.lost = lost;
    result.closed = { wonCount: won.count, lostCount: lost.count };
  }
  return result;
}

/** 1.6.3: bitta ustunni sahifalash (`old = true` — 30 kundan eskilari). */
export async function getBoardColumn(actor: Actor, stageId: string, q: BoardColumnQuery) {
  const s = scopeOf(actor, q);
  const now = Date.now();
  const since = new Date(now - ACTIVE_DAYS * 86_400_000);
  let colWhere: Prisma.Sql;
  if (stageId === 'WON' || stageId === 'LOST') {
    colWhere = Prisma.sql`d.status = ${stageId}::"DealStatus"`;
  } else {
    const st = await prisma.pipelineStage.findFirst({
      where: { id: stageId, segment: s.segment },
      select: { id: true },
    });
    if (!st) throw new AppError('STAGE_INVALID', { details: { stageId } });
    colWhere = Prisma.sql`d.status = 'OPEN' AND d."stageId" = ${stageId}::uuid`;
  }
  const age = q.old
    ? Prisma.sql`d."lastActivityAt" < ${since}`
    : Prisma.sql`d."lastActivityAt" >= ${since}`;
  const cur = q.cursor ? decodeCursor(q.cursor) : null;
  const after = cur
    ? Prisma.sql`AND (d."lastActivityAt", d.id) < (${cur.at}, ${cur.id}::uuid)`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<CardRow[]>`
    SELECT ${CARD_COLUMNS}
    FROM "Deal" d JOIN "Client" c ON c.id = d."clientId"
    WHERE ${filters(s)} AND ${colWhere} AND ${age} ${after}
    ORDER BY d."lastActivityAt" DESC, d.id DESC
    LIMIT ${BOARD_PAGE + 1}`;
  return page(rows, BOARD_PAGE, now);
}

/** 1.9.1: «Yangi kelganlar» — eng uzoq kutgan birinchi. */
export async function listUnsorted(
  actor: Actor,
  q: { limit: number; cursor?: string | undefined },
) {
  const now = Date.now();
  const cur = q.cursor ? decodeCursor(q.cursor) : null;
  const after = cur
    ? Prisma.sql`AND (d."lastActivityAt", d.id) > (${cur.at}, ${cur.id}::uuid)`
    : Prisma.empty;
  const rows = await prisma.$queryRaw<CardRow[]>`
    SELECT ${CARD_COLUMNS}
    FROM "Deal" d JOIN "Client" c ON c.id = d."clientId"
    WHERE d.segment = ${actor.segment}::"Segment" AND d.status = 'UNSORTED'
      AND c."deletedAt" IS NULL AND c."ownerId" IS NULL ${after}
    ORDER BY d."lastActivityAt" ASC, d.id ASC
    LIMIT ${q.limit + 1}`;
  return page(rows, q.limit, now);
}
