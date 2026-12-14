import type { ClientListQuery, ClientTab, Segment } from '@azauto/shared';
import { isUserActor, type Actor, type ServiceActor } from '../../lib/actor.js';
import { validationError } from '../../lib/errors.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { searchSql } from '../deals/board.service.js';
import { getBasicUsers } from '../users/users.service.js';
import { searchTerm } from './clientData.js';
import { seesAll } from './clients.service.js';

/** Mijozlar sahifasi (1.13.1), tablar sanog'i, qidiruv (1.13.2) va eksport (1.13.4). */

interface ListFilter {
  segment: Segment;
  tab: ClientTab;
  q?: string | undefined;
  ownerId?: string | null | undefined;
}

/** 1.5: Mijozlar sahifasida operator segmentdagi hammasini ko'radi; mas'ul filtri faqat adminda. */
function ownerFilter(actor: ServiceActor, ownerId: string | undefined) {
  return isUserActor(actor) && seesAll(actor) ? ownerId : undefined;
}

function tabWhere(tab: ClientTab): Prisma.ClientWhereInput {
  switch (tab) {
    case 'ALL':
      return {};
    case 'BOUGHT':
      return { purchasesCount: { gt: 0 } };
    case 'NOT_BOUGHT':
      return { purchasesCount: 0 };
    case 'REQUESTS_PENDING':
      return { productRequests: { some: { status: 'PENDING' } } };
    case 'REQUESTS_RESOLVED':
      return { productRequests: { some: { status: 'RESOLVED' } } };
    case 'COMPLAINTS_OPEN':
      return { complaints: { some: { status: 'OPEN' } } };
    case 'COMPLAINTS_RESOLVED':
      return { complaints: { some: { status: 'RESOLVED' } } };
  }
}

function baseWhere(f: ListFilter): Prisma.ClientWhereInput {
  const s = searchTerm(f.q);
  return {
    segment: f.segment,
    deletedAt: null,
    ...(f.ownerId ? { ownerId: f.ownerId } : {}),
    ...tabWhere(f.tab),
    ...(s
      ? {
          OR: [
            { searchText: { contains: s.text } },
            ...(s.digits
              ? [{ phones: { some: { isActive: true, key: { endsWith: s.digits } } } }]
              : []),
          ],
        }
      : {}),
  };
}

// Kursor: (lastMessageAt | null, id). Tartib: lastMessageAt desc nulls last, id.
function encodeCursor(at: Date | null, id: string) {
  return Buffer.from(JSON.stringify([at?.toISOString() ?? null, id])).toString('base64url');
}
function decodeCursor(c: string): { at: Date | null; id: string } {
  try {
    const [at, id] = JSON.parse(Buffer.from(c, 'base64url').toString()) as [string | null, string];
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('bad');
    const d = at ? new Date(at) : null;
    if (d && Number.isNaN(d.getTime())) throw new Error('bad');
    return { at: d, id };
  } catch {
    throw validationError({ cursor: ['INVALID'] });
  }
}

function cursorWhere(c: { at: Date | null; id: string }): Prisma.ClientWhereInput {
  if (!c.at) return { lastMessageAt: null, id: { gt: c.id } };
  return {
    OR: [
      { lastMessageAt: { lt: c.at } },
      { lastMessageAt: c.at, id: { gt: c.id } },
      { lastMessageAt: null },
    ],
  };
}

const TEXT_TABS: Partial<Record<ClientTab, 'requests' | 'complaints'>> = {
  REQUESTS_PENDING: 'requests',
  REQUESTS_RESOLVED: 'requests',
  COMPLAINTS_OPEN: 'complaints',
  COMPLAINTS_RESOLVED: 'complaints',
};

export async function listClients(actor: Actor, q: ClientListQuery) {
  const f: ListFilter = {
    segment: actor.segment,
    tab: q.tab,
    q: q.q,
    ownerId: ownerFilter(actor, q.ownerId),
  };
  const where: Prisma.ClientWhereInput = q.cursor
    ? { AND: [baseWhere(f), cursorWhere(decodeCursor(q.cursor))] }
    : baseWhere(f);
  const textKind = TEXT_TABS[q.tab];
  const status =
    q.tab === 'REQUESTS_PENDING'
      ? 'PENDING'
      : q.tab === 'REQUESTS_RESOLVED'
        ? 'RESOLVED'
        : q.tab === 'COMPLAINTS_OPEN'
          ? 'OPEN'
          : 'RESOLVED';
  const rows = await prisma.client.findMany({
    where,
    orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { id: 'asc' }],
    take: q.limit + 1,
    select: {
      id: true,
      number: true,
      name: true,
      avatarUrl: true,
      region: true,
      ownerId: true,
      purchasesSumUzs: true,
      lastMessageAt: true,
      lastInboundChannel: true,
      phones: { where: { isPrimary: true }, select: { e164: true }, take: 1 },
      vehicles: { orderBy: { createdAt: 'asc' }, select: { model: true, year: true }, take: 1 },
      identities: {
        where: { channel: { not: 'PHONE' } },
        orderBy: { createdAt: 'asc' },
        select: { channel: true },
        take: 1,
      },
      leadSource: { select: { type: true, channel: true } },
      stars: { where: { userId: actor.userId }, select: { userId: true } },
      _count: { select: { vehicles: true } },
      ...(textKind === 'requests'
        ? {
            productRequests: {
              where: { status: status as 'PENDING' | 'RESOLVED' },
              orderBy: { createdAt: 'desc' },
              select: { text: true },
              take: 1,
            },
          }
        : {}),
      ...(textKind === 'complaints'
        ? {
            complaints: {
              where: { status: status as 'OPEN' | 'RESOLVED' },
              orderBy: { createdAt: 'desc' },
              select: { text: true },
              take: 1,
            },
          }
        : {}),
    },
  });
  const items = rows.slice(0, q.limit);
  const owners = new Map(
    (await getBasicUsers(items.map((r) => r.ownerId).filter((x): x is string => !!x))).map((u) => [
      u.id,
      u.name,
    ]),
  );
  const last = items.at(-1);
  return {
    items: items.map((r) => {
      const v = r.vehicles[0];
      const text =
        (r as { productRequests?: { text: string }[] }).productRequests?.[0]?.text ??
        (r as { complaints?: { text: string }[] }).complaints?.[0]?.text;
      return {
        id: r.id,
        number: r.number,
        name: r.name,
        avatarUrl: r.avatarUrl,
        starred: r.stars.length > 0,
        primaryPhone: r.phones[0]?.e164 ?? null,
        region: r.region,
        firstVehicle: v ? [v.model, v.year].filter(Boolean).join(' · ') : null,
        vehicleCount: r._count.vehicles,
        channel:
          r.lastInboundChannel ??
          r.identities[0]?.channel ??
          (r.leadSource ? (r.leadSource.type === 'FORM' ? 'FORM' : r.leadSource.channel) : null),
        ownerId: r.ownerId,
        ownerName: r.ownerId ? (owners.get(r.ownerId) ?? null) : null,
        purchasesSumUzs: r.purchasesSumUzs,
        lastMessageAt: r.lastMessageAt,
        ...(textKind ? { text: text ?? null } : {}),
      };
    }),
    nextCursor: rows.length > q.limit && last ? encodeCursor(last.lastMessageAt, last.id) : null,
  };
}

/** Tablar sonlari bitta so'rovda (`COUNT(*) FILTER`). */
export async function countClients(
  actor: Actor,
  q: { q?: string | undefined; ownerId?: string | undefined },
) {
  const s = searchTerm(q.q);
  const ownerId = ownerFilter(actor, q.ownerId);
  const parts: Prisma.Sql[] = [
    Prisma.sql`c.segment = ${actor.segment}::"Segment"`,
    Prisma.sql`c."deletedAt" IS NULL`,
  ];
  if (ownerId) parts.push(Prisma.sql`c."ownerId" = ${ownerId}::uuid`);
  if (s) parts.push(searchSql(s));
  const [r] = await prisma.$queryRaw<Array<Record<ClientTab, number>>>`
    SELECT count(*)::int AS "ALL",
      count(*) FILTER (WHERE c."purchasesCount" > 0)::int AS "BOUGHT",
      count(*) FILTER (WHERE c."purchasesCount" = 0)::int AS "NOT_BOUGHT",
      count(*) FILTER (WHERE pr.pending)::int AS "REQUESTS_PENDING",
      count(*) FILTER (WHERE pr.resolved)::int AS "REQUESTS_RESOLVED",
      count(*) FILTER (WHERE cp.open)::int AS "COMPLAINTS_OPEN",
      count(*) FILTER (WHERE cp.resolved)::int AS "COMPLAINTS_RESOLVED"
    FROM "Client" c
    LEFT JOIN (
      SELECT "clientId", bool_or(status = 'PENDING') AS pending, bool_or(status = 'RESOLVED') AS resolved
      FROM "ProductRequest" GROUP BY "clientId") pr ON pr."clientId" = c.id
    LEFT JOIN (
      SELECT "clientId", bool_or(status = 'OPEN') AS open, bool_or(status = 'RESOLVED') AS resolved
      FROM "Complaint" GROUP BY "clientId") cp ON cp."clientId" = c.id
    WHERE ${Prisma.join(parts, ' AND ')}`;
  return r;
}

/** `searchClientIds` (S.3.2, 4 va 7-modullar). */
export async function searchClientIds(q: string, segment: Segment, limit = 50): Promise<string[]> {
  const s = searchTerm(q);
  if (!s) return [];
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT c.id FROM "Client" c
    WHERE c.segment = ${segment}::"Segment" AND c."deletedAt" IS NULL AND ${searchSql(s)}
    ORDER BY c."lastMessageAt" DESC NULLS LAST, c.id
    LIMIT ${Math.min(Math.max(limit, 1), 500)}`;
  return rows.map((r) => r.id);
}

// --- Eksport ---

export const EXPORT_BATCH = 1000;
export const EXPORT_COLUMNS = [
  'id',
  'name',
  'phone',
  'region',
  'source',
  'owner',
  'vehicle_model',
  'vehicle_year',
  'telegram',
] as const;

/**
 * `exportClientRows` (S.3.2, 7.9.3): kursor bilan 1000 tadan. Ustunlar qayta import qilinadigan
 * to'plam (1.13.4 dagi ID, ism, telefonlar, mas'ul, mashinalardan keng).
 */
export async function* exportClientRows(ctx: {
  segment: Segment;
  actor: ServiceActor;
  filters: unknown;
}): AsyncGenerator<Record<string, string>[]> {
  const fl = (ctx.filters ?? {}) as { tab?: ClientTab; q?: string; ownerId?: string };
  const where = baseWhere({
    segment: ctx.segment,
    tab: fl.tab ?? 'ALL',
    q: fl.q,
    ownerId: ownerFilter(ctx.actor, fl.ownerId),
  });
  const logins = new Map<string, string>();
  let cursor: string | null = null;
  for (;;) {
    const rows: Array<{
      id: string;
      number: number;
      name: string;
      region: string | null;
      sourceCode: string | null;
      ownerId: string | null;
      telegramUsername: string | null;
      phones: { e164: string }[];
      vehicles: { model: string; year: number | null }[];
    }> = await prisma.client.findMany({
      where: cursor ? { AND: [where, { id: { gt: cursor } }] } : where,
      orderBy: { id: 'asc' },
      take: EXPORT_BATCH,
      select: {
        id: true,
        number: true,
        name: true,
        region: true,
        sourceCode: true,
        ownerId: true,
        telegramUsername: true,
        phones: { orderBy: { position: 'asc' }, select: { e164: true } },
        vehicles: { orderBy: { createdAt: 'asc' }, select: { model: true, year: true } },
      },
    });
    if (!rows.length) return;
    const missing = [...new Set(rows.map((r) => r.ownerId))].filter(
      (id): id is string => !!id && !logins.has(id),
    );
    if (missing.length) {
      for (const u of await prisma.user.findMany({
        where: { id: { in: missing } },
        select: { id: true, login: true },
      })) {
        logins.set(u.id, u.login);
      }
    }
    yield rows.map((r) => ({
      id: String(r.number),
      name: r.name,
      phone: r.phones.map((p) => p.e164).join(';'),
      region: r.region ?? '',
      source: r.sourceCode ?? '',
      owner: r.ownerId ? (logins.get(r.ownerId) ?? '') : '',
      vehicle_model: r.vehicles[0]?.model ?? '',
      vehicle_year: r.vehicles[0]?.year ? String(r.vehicles[0].year) : '',
      telegram: r.telegramUsername ?? '',
    }));
    if (rows.length < EXPORT_BATCH) return;
    cursor = rows.at(-1)!.id;
  }
}

/** 7.9.2: formula in'ektsiyasidan himoya; telefon `+998…` va manfiy son buzilmaydi. */
export function csvCell(v: string): string {
  let s = v;
  if (/^[=@\t\r]/.test(s) || /^[+-](?![\d\s])/.test(s)) s = `'${s}`;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvLine(values: readonly string[]): string {
  return `${values.map(csvCell).join(',')}\r\n`;
}
