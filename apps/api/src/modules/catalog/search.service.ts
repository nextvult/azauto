import {
  CATALOG_LIMITS,
  codeDigits,
  normalizeCode,
  toSearchText,
  VIN_RE,
  type CatalogOeListQuery,
  type CatalogRowsQuery,
} from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { Prisma, prisma } from '../../lib/prisma.js';
import { findClientsByVin } from '../clients/clients.service.js';
import { productLookup } from '../sales/sales.contract.js';
import { setCatalogLinkFilter } from '../sales/lookup.service.js';
import { getSetting } from '../settings/settings.service.js';
import { activeCodeTypes, primaryType } from './codeTypes.service.js';
import { linkView } from './cards.service.js';
import { getStats } from './stats.service.js';
import { enrichProducts, loadRows } from './views.js';

/** Qidiruv (8.9.7), «Barcha ma'lumotlar» (8.9.10) va OE ro'yxati (8.9.6). */

/**
 * 4-modul `productLookup` «bog'lanmagan» tovarlarni shu filtr bilan aniqlaydi: tovar katalog raqami
 * o'chirilmagan kartochka/zavod qatorining biror kodiga yoki OE bog'lanishiga teng bo'lsa — bog'langan.
 */
export function installLinkFilter(): void {
  setCatalogLinkFilter((alias) => {
    const col = Prisma.raw(`${alias}."catalogNormalized"`);
    return Prisma.sql`(EXISTS (SELECT 1 FROM "CatalogCode" cc
        LEFT JOIN "CatalogCard" ck ON ck.id = cc."cardId"
        LEFT JOIN "CatalogFactoryRow" cf ON cf.id = cc."factoryRowId"
        WHERE cc.norm = ${col}
          AND ((cc."cardId" IS NOT NULL AND ck."deletedAt" IS NULL) OR (cc."factoryRowId" IS NOT NULL AND NOT cf."isDeleted")))
      OR EXISTS (SELECT 1 FROM "CatalogOeLink" cl WHERE cl."oeNorm" = ${col} OR cl."targetNorm" = ${col}))`;
  });
}

type Hit = { kind: 'C' | 'F'; id: string; lvl: number; updatedAt: Date; basedOn: string | null };

export interface Parsed {
  nq: string;
  dq: string;
  tokens: string[];
}

export function parseQuery(q: string): Parsed {
  const nq = normalizeCode(q);
  return {
    nq,
    dq: codeDigits(nq),
    tokens: q
      .split(/\s+/)
      .map((t) => toSearchText(t))
      .filter((t) => t.length >= 2),
  };
}

const CAP = 1000;

/** Daraja 1–4 (`CatalogCode` bo'yicha bitta `UNION ALL`) va daraja 5 (`searchText` trigram). */
async function rawHits(p: Parsed, o: { positionCode?: string | undefined } = {}): Promise<Hit[]> {
  const types = await activeCodeTypes();
  const parts: Prisma.Sql[] = [];
  if (p.nq.length >= 2) {
    parts.push(
      Prisma.sql`SELECT c."cardId", c."factoryRowId", 1 AS lvl FROM "CatalogCode" c WHERE c.kind = 'OE' AND c.norm = ${p.nq}`,
    );
    parts.push(Prisma.sql`SELECT c."cardId", c."factoryRowId", 1 AS lvl FROM "CatalogOeLink" l
      JOIN "CatalogCode" c ON c.norm = l."targetNorm"
        AND ((l."targetKind" = 'STANDARD' AND c.kind = 'STANDARD' AND c."typeKey" = l."targetTypeKey")
          OR (l."targetKind" = 'BRAND' AND c.kind = 'BRAND' AND lower(c.brand) = lower(l."targetBrand")))
      WHERE l."oeNorm" = ${p.nq}`);
    parts.push(Prisma.sql`SELECT c."cardId", c."factoryRowId", 2 AS lvl FROM "CatalogCode" c
      WHERE c.kind IN ('STANDARD', 'BRAND') AND c.norm = ${p.nq}`);
    if (/^\d+$/.test(p.nq)) {
      for (const t of types.filter((x) => x.optionalPrefix)) {
        parts.push(Prisma.sql`SELECT c."cardId", c."factoryRowId", 2 AS lvl FROM "CatalogCode" c
          WHERE c.kind = 'STANDARD' AND c."typeKey" = ${t.key} AND c.norm = ${t.optionalPrefix! + p.nq}`);
      }
    }
    if (p.dq.length >= 3) {
      parts.push(Prisma.sql`SELECT c."cardId", c."factoryRowId", 3 AS lvl FROM "CatalogCode" c
        WHERE c.kind = 'STANDARD' AND c.digits = ${p.dq}`);
    }
    if (p.nq.length >= 3) {
      parts.push(Prisma.sql`(SELECT c."cardId", c."factoryRowId", 4 AS lvl FROM "CatalogCode" c
        WHERE c.norm LIKE ${`${p.nq}%`} LIMIT ${CAP * 2})`);
    }
  }
  const pos = o.positionCode;
  const cardPos = pos ? Prisma.sql`AND k."positionCode" = ${pos}` : Prisma.empty;
  const rowPos = pos ? Prisma.sql`AND r."positionCode" = ${pos}` : Prisma.empty;
  const q14 = parts.length
    ? prisma.$queryRaw<Hit[]>`
      WITH hits AS (${Prisma.join(parts, ' UNION ALL ')}),
      owners AS (SELECT "cardId" AS cid, "factoryRowId" AS fid, min(lvl) AS lvl FROM hits GROUP BY 1, 2)
      (SELECT 'C' AS kind, k.id, o.lvl, k."updatedAt", k."basedOnFactoryRowId" AS "basedOn"
        FROM owners o JOIN "CatalogCard" k ON k.id = o.cid WHERE k."deletedAt" IS NULL ${cardPos}
        ORDER BY o.lvl, k."updatedAt" DESC LIMIT ${CAP})
      UNION ALL
      (SELECT 'F' AS kind, r.id, o.lvl, r."updatedAt", NULL AS "basedOn"
        FROM owners o JOIN "CatalogFactoryRow" r ON r.id = o.fid WHERE NOT r."isDeleted" ${rowPos}
        ORDER BY o.lvl, r."updatedAt" DESC LIMIT ${CAP})`
    : Promise.resolve([] as Hit[]);
  const q5 = level5(p, cardPos, rowPos);
  const [a, b] = await Promise.all([q14, q5]);
  const best = new Map<string, Hit>();
  for (const h of [...a, ...b]) {
    const k = `${h.kind}:${h.id}`;
    const ex = best.get(k);
    if (!ex || h.lvl < ex.lvl) best.set(k, { ...h, lvl: Number(h.lvl) });
  }
  return [...best.values()];
}

async function level5(p: Parsed, cardPos: Prisma.Sql, rowPos: Prisma.Sql): Promise<Hit[]> {
  if (!p.tokens.length) return [];
  const likeCard = Prisma.join(
    p.tokens.map((t) => Prisma.sql`k."searchText" LIKE ${`%${t}%`}`),
    ' AND ',
  );
  const likeRow = Prisma.join(
    p.tokens.map((t) => Prisma.sql`r."searchText" LIKE ${`%${t}%`}`),
    ' AND ',
  );
  const [text, vehicleNorms] = await Promise.all([
    prisma.$queryRaw<Hit[]>`
      (SELECT 'C' AS kind, k.id, 5 AS lvl, k."updatedAt", k."basedOnFactoryRowId" AS "basedOn" FROM "CatalogCard" k
        WHERE k."deletedAt" IS NULL AND ${likeCard} ${cardPos} ORDER BY k."updatedAt" DESC LIMIT ${CAP})
      UNION ALL
      (SELECT 'F' AS kind, r.id, 5 AS lvl, r."updatedAt", NULL AS "basedOn" FROM "CatalogFactoryRow" r
        WHERE NOT r."isDeleted" AND ${likeRow} ${rowPos} ORDER BY r."updatedAt" DESC LIMIT ${CAP})`,
    productLookup.searchByVehicleWords(p.tokens, 500),
  ]);
  const norms = vehicleNorms.map((v) => v.catalogNorm).filter(Boolean);
  if (!norms.length) return text;
  const viaProducts = await prisma.$queryRaw<Hit[]>`
    WITH o AS (SELECT DISTINCT "cardId", "factoryRowId" FROM "CatalogCode" WHERE norm = ANY(${norms}::text[]))
    (SELECT 'C' AS kind, k.id, 5 AS lvl, k."updatedAt", k."basedOnFactoryRowId" AS "basedOn"
      FROM o JOIN "CatalogCard" k ON k.id = o."cardId" WHERE k."deletedAt" IS NULL ${cardPos} LIMIT ${CAP})
    UNION ALL
    (SELECT 'F' AS kind, r.id, 5 AS lvl, r."updatedAt", NULL AS "basedOn"
      FROM o JOIN "CatalogFactoryRow" r ON r.id = o."factoryRowId" WHERE NOT r."isDeleted" ${rowPos} LIMIT ${CAP})`;
  return [...text, ...viaProducts];
}

const order = (a: Hit, b: Hit) =>
  a.lvl - b.lvl ||
  b.updatedAt.getTime() - a.updatedAt.getTime() ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Almashtirish qoidasi (8.9.7): asoslangan kartochka bor zavod qatori o'rniga kartochka; natijadagi
 * kartochkalarning asosiy kodi bo'yicha qolgan zavod qatorlari zavod guruhiga qo'shiladi.
 */
async function rank(hits: Hit[], limits: { cards: number; factory: number } | null) {
  const cards = new Map(hits.filter((h) => h.kind === 'C').map((h) => [h.id, h]));
  let rows = hits.filter((h) => h.kind === 'F');
  if (rows.length) {
    const based = await prisma.catalogCard.findMany({
      where: { deletedAt: null, basedOnFactoryRowId: { in: rows.map((r) => r.id) } },
      select: { id: true, basedOnFactoryRowId: true, updatedAt: true },
    });
    const byRow = new Map(based.map((b) => [b.basedOnFactoryRowId!, b]));
    rows = rows.filter((r) => {
      const b = byRow.get(r.id);
      if (!b) return true;
      const ex = cards.get(b.id);
      if (!ex || r.lvl < ex.lvl)
        cards.set(b.id, { kind: 'C', id: b.id, lvl: r.lvl, updatedAt: b.updatedAt, basedOn: r.id });
      return false;
    });
  }
  const cardList = [...cards.values()].sort(order).slice(0, limits?.cards ?? Infinity);
  if (cardList.length && limits) {
    const primary = primaryType(await activeCodeTypes());
    if (primary) {
      const extra = await prisma.$queryRaw<Array<{ id: string; updatedAt: Date; cardId: string }>>`
        SELECT DISTINCT ON (r.id) r.id, r."updatedAt", kc."cardId" FROM "CatalogCode" kc
        JOIN "CatalogCode" rc ON rc.norm = kc.norm AND rc.kind = 'STANDARD' AND rc."typeKey" = ${primary.key} AND rc."factoryRowId" IS NOT NULL
        JOIN "CatalogFactoryRow" r ON r.id = rc."factoryRowId" AND NOT r."isDeleted"
        WHERE kc."cardId" = ANY(${cardList.map((c) => c.id)}::uuid[]) AND kc.kind = 'STANDARD' AND kc."typeKey" = ${primary.key}
          AND NOT EXISTS (SELECT 1 FROM "CatalogCard" b WHERE b."basedOnFactoryRowId" = r.id AND b."deletedAt" IS NULL)
        LIMIT ${CAP}`;
      const have = new Set(rows.map((r) => r.id));
      const lvlOf = new Map(cardList.map((c) => [c.id, c.lvl]));
      for (const e of extra) {
        if (have.has(e.id)) continue;
        have.add(e.id);
        rows.push({
          kind: 'F',
          id: e.id,
          lvl: lvlOf.get(e.cardId) ?? 5,
          updatedAt: e.updatedAt,
          basedOn: null,
        });
      }
    }
  }
  return { cards: cardList, factory: rows.sort(order).slice(0, limits?.factory ?? Infinity) };
}

/** `GET /catalog/search?q=` (8.9.7). */
export async function search(actor: Actor, q: string) {
  const p = parseQuery(q);
  const [hits, stats, links] = await Promise.all([
    rawHits(p),
    getStats(),
    p.nq.length >= 4
      ? prisma.catalogOeLink.findMany({ where: { oeNorm: p.nq }, orderBy: { createdAt: 'asc' } })
      : Promise.resolve([]),
  ]);
  const r = await rank(hits, {
    cards: CATALOG_LIMITS.searchCards,
    factory: CATALOG_LIMITS.searchFactory,
  });
  const [loaded, unlinked, users] = await Promise.all([
    loadRows(
      r.cards.map((c) => c.id),
      r.factory.map((f) => f.id),
      { segment: actor.segment, withProducts: true },
    ),
    productLookup.searchUnlinked(q, CATALOG_LIMITS.searchProducts),
    links.length
      ? prisma.user.findMany({
          where: { id: { in: [...new Set(links.map((l) => l.createdById))] } },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);
  const products = await enrichProducts(unlinked, actor.segment);
  const names = new Map(users.map((u) => [u.id, u.name]));
  const cards = r.cards.map((h) => ({ ...loaded.cards.get(h.id)!, level: h.lvl }));
  const factory = r.factory.map((h) => ({ ...loaded.factory.get(h.id)!, level: h.lvl }));
  let vin = null;
  if (VIN_RE.test(p.nq)) {
    const clients = await findClientsByVin(p.nq, actor.segment);
    vin = {
      value: p.nq,
      hint: 'CATALOG_VIN_HINT',
      clients: clients.map((c) => ({ id: c.id, name: c.name })),
    };
  }
  let notFound = null;
  const single = q.trim().split(/\s+/).length === 1;
  if (
    !cards.length &&
    !factory.length &&
    !products.length &&
    single &&
    p.nq.length >= 5 &&
    p.dq.length >= 3
  ) {
    const lookups = await getSetting('catalog.externalLookups');
    notFound = {
      suggestAddOe: true,
      externalLookups: lookups.map((l) => ({
        key: l.key,
        name: l.name,
        url: l.url.replace('{code}', encodeURIComponent(p.nq)),
      })),
    };
  }
  return {
    meta: {
      query: q,
      normalized: p.nq,
      factoryLoaded: stats.factoryRows > 0,
      counts: { cards: cards.length, factory: factory.length, products: products.length },
      totals: { factoryRows: stats.factoryRows, cards: stats.cards },
      translation: stats.translation,
    },
    oeHits: links.map((l) => ({
      oe: l.oeValue,
      target:
        l.targetKind === 'STANDARD'
          ? { typeKey: l.targetTypeKey, value: l.targetValue }
          : { brand: l.targetBrand, value: l.targetValue },
      createdBy: { id: l.createdById, name: names.get(l.createdById) ?? null },
    })),
    cards,
    factory,
    products,
    vin,
    notFound,
  };
}

// --- «Barcha ma'lumotlar» (8.9.10) ---

function enc(v: unknown[]): string {
  return Buffer.from(JSON.stringify(v)).toString('base64url');
}
function dec<T>(s: string | undefined): T | null {
  if (!s) return null;
  try {
    return JSON.parse(Buffer.from(s, 'base64url').toString()) as T;
  } catch {
    return null;
  }
}

export async function rows(actor: Actor, q: CatalogRowsQuery) {
  if (q.kind === 'PRODUCT') {
    const r = await productLookup.search(q.q ?? '', q.cursor, q.limit);
    return { items: await enrichProducts(r.items, actor.segment), nextCursor: r.nextCursor };
  }
  if (q.kind === 'OE_LINK')
    return oeList({ source: 'LINK', limit: q.limit, q: q.q, cursor: q.cursor });
  const kind = q.kind === 'CARD' ? 'C' : 'F';
  let page: Array<{ id: string; lvl: number | null }>;
  let next: string | null = null;
  if (q.q && q.q.length >= 2) {
    const ranked = await rank(
      await rawHits(parseQuery(q.q), { positionCode: q.positionCode }),
      null,
    );
    const list = (kind === 'C' ? ranked.cards : ranked.factory).sort(
      (a, b) => a.lvl - b.lvl || (a.id < b.id ? -1 : 1),
    );
    const cur = dec<[number, string]>(q.cursor);
    const after = cur
      ? list.filter((h) => h.lvl > cur[0] || (h.lvl === cur[0] && h.id > cur[1]))
      : list;
    page = after.slice(0, q.limit).map((h) => ({ id: h.id, lvl: h.lvl }));
    const last = page.at(-1);
    if (after.length > q.limit && last) next = enc([last.lvl, last.id]);
  } else {
    const cur = dec<[string]>(q.cursor)?.[0];
    const where = {
      ...(cur ? { id: { gt: cur } } : {}),
      ...(q.positionCode ? { positionCode: q.positionCode } : {}),
    };
    const ids =
      kind === 'C'
        ? await prisma.catalogCard.findMany({
            where: { ...where, deletedAt: null },
            orderBy: { id: 'asc' },
            take: q.limit + 1,
            select: { id: true },
          })
        : await prisma.catalogFactoryRow.findMany({
            where: { ...where, isDeleted: false, basedCards: { none: { deletedAt: null } } },
            orderBy: { id: 'asc' },
            take: q.limit + 1,
            select: { id: true },
          });
    page = ids.slice(0, q.limit).map((x) => ({ id: x.id, lvl: null }));
    const last = page.at(-1);
    if (ids.length > q.limit && last) next = enc([last.id]);
  }
  const loaded = await loadRows(
    kind === 'C' ? page.map((p) => p.id) : [],
    kind === 'F' ? page.map((p) => p.id) : [],
    { segment: actor.segment, withProducts: true },
  );
  const items = page.map((p) =>
    kind === 'C'
      ? { ...loaded.cards.get(p.id)!, level: p.lvl }
      : { ...loaded.factory.get(p.id)!, level: p.lvl },
  );
  return { items, nextCursor: next };
}

// --- OE raqamlar ro'yxati (8.9.6) ---

export async function oeList(
  q: Pick<CatalogOeListQuery, 'source' | 'limit'> & {
    q?: string | undefined;
    cursor?: string | undefined;
  },
) {
  const s = q.q?.trim() ?? '';
  const ns = normalizeCode(s);
  const words = toSearchText(s);
  if (q.source === 'PRODUCT') {
    const r = await productLookup.listUnlinked(s || undefined, q.cursor, q.limit);
    return {
      items: r.items.map((p) => ({
        oe: p.catalogNumber,
        oeNorm: p.catalogNorm,
        product: p,
        inStock: Number(p.available) > 0,
      })),
      nextCursor: r.nextCursor,
    };
  }
  const cur = q.cursor;
  if (q.source === 'LINK') {
    const where: Prisma.CatalogOeLinkWhereInput = {
      ...(cur ? { id: { gt: cur } } : {}),
      ...(s
        ? {
            OR: [
              ...(ns ? [{ oeNorm: { startsWith: ns } }, { targetNorm: { startsWith: ns } }] : []),
              { vehicleNote: { contains: s, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const list = await prisma.catalogOeLink.findMany({
      where,
      orderBy: { id: 'asc' },
      take: q.limit + 1,
    });
    const page = list.slice(0, q.limit);
    const users = await prisma.user.findMany({
      where: { id: { in: [...new Set(page.map((l) => l.createdById))] } },
      select: { id: true, name: true },
    });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return {
      items: page.map((l) =>
        linkView(l, { id: l.createdById, name: names.get(l.createdById) ?? null }),
      ),
      nextCursor: list.length > q.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
  // CARD: kartochkalardagi OE raqamlar.
  const conds: Prisma.Sql[] = [Prisma.sql`c.kind = 'OE'`, Prisma.sql`k."deletedAt" IS NULL`];
  if (cur) conds.push(Prisma.sql`c.id > ${cur}::uuid`);
  if (s) {
    const or: Prisma.Sql[] = [];
    if (ns) {
      or.push(Prisma.sql`c.norm LIKE ${`${ns}%`}`);
      or.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "CatalogCode" x WHERE x."cardId" = k.id AND x.norm LIKE ${`${ns}%`})`,
      );
    }
    if (words) or.push(Prisma.sql`k."searchText" LIKE ${`%${words}%`}`);
    if (or.length) conds.push(Prisma.sql`(${Prisma.join(or, ' OR ')})`);
  }
  const list = await prisma.$queryRaw<
    Array<{ id: string; value: string; norm: string; cardId: string }>
  >`
    SELECT c.id, c.value, c.norm, c."cardId" FROM "CatalogCode" c JOIN "CatalogCard" k ON k.id = c."cardId"
    WHERE ${Prisma.join(conds, ' AND ')} ORDER BY c.id LIMIT ${q.limit + 1}`;
  const page = list.slice(0, q.limit);
  const cards = await prisma.catalogCard.findMany({
    where: { id: { in: [...new Set(page.map((x) => x.cardId))] } },
    select: {
      id: true,
      vehicles: true,
      codes: {
        where: { kind: { not: 'OE' } },
        orderBy: { position: 'asc' },
        select: { kind: true, typeKey: true, brand: true, value: true },
      },
    },
  });
  const byId = new Map(cards.map((c) => [c.id, c]));
  return {
    items: page.map((x) => {
      const c = byId.get(x.cardId)!;
      return {
        id: x.id,
        oe: x.value,
        oeNorm: x.norm,
        card: {
          id: c.id,
          vehicles: c.vehicles,
          codes: c.codes.map((k) =>
            k.kind === 'BRAND'
              ? { brand: k.brand, value: k.value }
              : { type: k.typeKey, value: k.value },
          ),
        },
      };
    }),
    nextCursor: list.length > q.limit ? (page.at(-1)?.id ?? null) : null,
  };
}
