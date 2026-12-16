import type { Segment } from '@azauto/shared';
import { prisma } from '../../lib/prisma.js';
import { publicFileUrl } from '../files/files.service.js';
import { productLookup } from '../sales/sales.contract.js';
import { D } from '../sales/money.js';

/** Kartochka va zavod qatori ko'rinishlari (8.9.5, 8.9.7) — hammasi to'plam so'rovlari bilan. */

type CodeRow = {
  id: string;
  cardId: string | null;
  factoryRowId: string | null;
  kind: 'STANDARD' | 'BRAND' | 'OE';
  typeKey: string | null;
  brand: string | null;
  value: string;
  norm: string;
  position: number;
};

export type ProductItem = Awaited<ReturnType<typeof productLookup.findByNorms>>[number] & {
  priceUzs: string | null;
  oldPriceUzs: string | null;
  discountPercent: number | null;
  priceUsd?: string | null;
  inStock: boolean;
};

const img = (i: { id: string; fileId: string; thumbFileId: string }) => ({
  id: i.id,
  url: publicFileUrl(i.fileId),
  thumbUrl: publicFileUrl(i.thumbFileId),
});

async function codesOf(where: { cardId?: string[]; factoryRowId?: string[] }) {
  const ors = [];
  if (where.cardId?.length) ors.push({ cardId: { in: where.cardId } });
  if (where.factoryRowId?.length) ors.push({ factoryRowId: { in: where.factoryRowId } });
  if (!ors.length) return [] as CodeRow[];
  return prisma.catalogCode.findMany({
    where: { OR: ors },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      cardId: true,
      factoryRowId: true,
      kind: true,
      typeKey: true,
      brand: true,
      value: true,
      norm: true,
      position: true,
    },
  });
}

/** Narx va qoldiq bilan tovarlar (bitta `findByNorms` + bitta `shopPrice`). */
export async function productsByNorms(norms: string[], segment: Segment): Promise<ProductItem[]> {
  return enrichProducts(await productLookup.findByNorms(norms), segment);
}

/** `ProductBrief` ga narx (xodim segmenti bo'yicha) bitta so'rov bilan. Tannarx chiqmaydi. */
export async function enrichProducts(
  items: Awaited<ReturnType<typeof productLookup.findByNorms>>,
  segment: Segment,
): Promise<ProductItem[]> {
  if (!items.length) return [];
  const prices = await productLookup.shopPrice(
    items.map((i) => i.id),
    { segment },
  );
  const byId = new Map(prices.map((p) => [p.productId, p.price]));
  return items.map((i) => {
    const p = byId.get(i.id) ?? null;
    return {
      ...i,
      priceUzs: p?.unitPriceUzs ?? null,
      oldPriceUzs: p && p.listPriceUzs !== p.unitPriceUzs ? p.listPriceUzs : null,
      discountPercent: p?.discountPercent ?? null,
      ...(segment === 'WHOLESALE' ? { priceUsd: p?.priceUsd ?? null } : {}),
      inStock: D(i.available).greaterThan(0),
    };
  });
}

/** OE raqamlarining qo'lda bog'langan nishonlari (8.9.8). */
async function linkTargets(oeNorms: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!oeNorms.length) return out;
  const links = await prisma.catalogOeLink.findMany({
    where: { oeNorm: { in: [...new Set(oeNorms)] } },
    select: { oeNorm: true, targetNorm: true },
  });
  for (const l of links) out.set(l.oeNorm, [...(out.get(l.oeNorm) ?? []), l.targetNorm]);
  return out;
}

export interface Loaded {
  cards: Map<string, ReturnType<typeof cardShape>>;
  factory: Map<string, ReturnType<typeof factoryShape>>;
}

function cardShape(
  c: {
    id: string;
    positionCode: string | null;
    note: string | null;
    vehicles: string[];
    basedOnFactoryRowId: string | null;
    createdById: string;
    createdAt: Date;
    updatedAt: Date;
    version: number;
  },
  codes: CodeRow[],
  images: Array<{ id: string; url: string; thumbUrl: string }>,
  createdBy: { id: string; name: string | null },
) {
  return {
    id: c.id,
    codes: codes
      .filter((x) => x.kind === 'STANDARD')
      .map((x) => ({ type: x.typeKey!, value: x.value })),
    brandCodes: codes
      .filter((x) => x.kind === 'BRAND')
      .map((x) => ({ brand: x.brand!, code: x.value })),
    oeNumbers: codes.filter((x) => x.kind === 'OE').map((x) => x.value),
    vehicles: c.vehicles,
    positionCode: c.positionCode,
    note: c.note,
    images,
    basedOn: c.basedOnFactoryRowId ? { id: c.basedOnFactoryRowId } : null,
    createdBy,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    version: c.version,
    products: [] as ProductItem[],
  };
}

function factoryShape(
  r: {
    id: string;
    vehicleOriginal: string;
    vehicleLatin: string | null;
    positionCode: string | null;
    updatedAt: Date;
  },
  codes: CodeRow[],
  drawing: { id: string; url: string; thumbUrl: string } | null,
) {
  return {
    id: r.id,
    vehicleOriginal: r.vehicleOriginal,
    vehicleLatin: r.vehicleLatin,
    positionCode: r.positionCode,
    codes: codes.map((x) => ({ type: x.typeKey!, value: x.value })),
    drawing,
    updatedAt: r.updatedAt,
    products: [] as ProductItem[],
  };
}

/**
 * Kartochka va zavod qatorlarini yuklash: kodlar, rasmlar, mualliflar va mos tovarlar — har biri
 * bitta so'rov (N+1 yo'q). `withProducts` bo'lsa tovarlar `productsByNorms` bilan taqsimlanadi.
 */
export async function loadRows(
  cardIds: string[],
  factoryIds: string[],
  o: { segment: Segment; withProducts?: boolean },
): Promise<Loaded> {
  const [cards, rows, codes, images] = await Promise.all([
    cardIds.length ? prisma.catalogCard.findMany({ where: { id: { in: cardIds } } }) : [],
    factoryIds.length
      ? prisma.catalogFactoryRow.findMany({ where: { id: { in: factoryIds } } })
      : [],
    codesOf({ cardId: cardIds, factoryRowId: factoryIds }),
    cardIds.length || factoryIds.length
      ? prisma.catalogImage.findMany({
          where: {
            OR: [
              ...(cardIds.length ? [{ cardId: { in: cardIds } }] : []),
              ...(factoryIds.length ? [{ factoryRowId: { in: factoryIds } }] : []),
            ],
          },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        })
      : [],
  ]);
  // Kartochkada rasm bo'lmasa asoslangan qatorning chizmasi (8.9.5).
  const basedIds = cards.map((c) => c.basedOnFactoryRowId).filter((x): x is string => !!x);
  const basedDrawings = basedIds.length
    ? await prisma.catalogImage.findMany({
        where: { factoryRowId: { in: basedIds } },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      })
    : [];
  const users = cards.length
    ? await prisma.user.findMany({
        where: { id: { in: [...new Set(cards.map((c) => c.createdById))] } },
        select: { id: true, name: true },
      })
    : [];
  const names = new Map(users.map((u) => [u.id, u.name]));
  const out: Loaded = { cards: new Map(), factory: new Map() };
  for (const c of cards) {
    let imgs = images.filter((i) => i.cardId === c.id).map(img);
    if (!imgs.length && c.basedOnFactoryRowId) {
      const d = basedDrawings.find((i) => i.factoryRowId === c.basedOnFactoryRowId);
      if (d) imgs = [img(d)];
    }
    out.cards.set(
      c.id,
      cardShape(
        c,
        codes.filter((x) => x.cardId === c.id),
        imgs,
        { id: c.createdById, name: names.get(c.createdById) ?? null },
      ),
    );
  }
  for (const r of rows) {
    const d = images.find((i) => i.factoryRowId === r.id);
    out.factory.set(
      r.id,
      factoryShape(
        r,
        codes.filter((x) => x.factoryRowId === r.id),
        d ? img(d) : null,
      ),
    );
  }
  if (o.withProducts) {
    const oe = codes.filter((x) => x.kind === 'OE').map((x) => x.norm);
    const targets = await linkTargets(oe);
    const normsOf = (owner: (x: CodeRow) => boolean) => {
      const own = codes.filter(owner);
      return new Set([
        ...own.map((x) => x.norm),
        ...own.flatMap((x) => (x.kind === 'OE' ? (targets.get(x.norm) ?? []) : [])),
      ]);
    };
    const all = new Set<string>();
    const perCard = new Map<string, Set<string>>();
    const perRow = new Map<string, Set<string>>();
    for (const id of out.cards.keys()) {
      const s = normsOf((x) => x.cardId === id);
      perCard.set(id, s);
      s.forEach((n) => all.add(n));
    }
    for (const id of out.factory.keys()) {
      const s = normsOf((x) => x.factoryRowId === id);
      perRow.set(id, s);
      s.forEach((n) => all.add(n));
    }
    const products = await productsByNorms([...all], o.segment);
    for (const [id, s] of perCard)
      out.cards.get(id)!.products = products.filter((p) => p.catalogNorm && s.has(p.catalogNorm));
    for (const [id, s] of perRow)
      out.factory.get(id)!.products = products.filter((p) => p.catalogNorm && s.has(p.catalogNorm));
  }
  return out;
}
