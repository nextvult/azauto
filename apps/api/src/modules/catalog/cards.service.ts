import {
  codeDigits,
  normalizeCode,
  toSearchText,
  type CatalogCardBody,
  type CatalogCardPatchBody,
  type CatalogOeLinkBody,
} from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import {
  isUniqueViolation,
  prisma,
  transaction,
  uniqueViolationTarget,
  type Tx,
} from '../../lib/prisma.js';
import { rooms } from '../../lib/socket.js';
import { writeAudit } from '../audit/audit.service.js';
import { publish8 } from '../delivery/delivery.events.js';
import { getSetting } from '../settings/settings.service.js';
import {
  activeCodeTypes,
  matchesPattern,
  primaryType,
  type CodeType,
} from './codeTypes.service.js';
import { invalidateStats } from './stats.service.js';
import { loadRows } from './views.js';

/** Bizning kartochkalar (8.9.5) va OE bog'lanishlari (8.9.6). */

const SOCKET = [rooms.admins, rooms.segment('RETAIL'), rooms.segment('WHOLESALE')];
const meta = (a: Actor) => ({ actorId: a.userId, ip: a.ip, requestId: a.requestId });

type CodeData = {
  kind: 'STANDARD' | 'BRAND' | 'OE';
  typeKey: string | null;
  brand: string | null;
  value: string;
  norm: string;
  digits: string;
  position: number;
};

type CardFields = Required<
  Pick<CatalogCardBody, 'codes' | 'brandCodes' | 'oeNumbers' | 'vehicles'>
> &
  Pick<CatalogCardBody, 'positionCode' | 'note'>;

/** Tekshiruv va kod qatorlari (8.9.5 jadvali). */
async function prepare(f: CardFields, types: CodeType[]) {
  const primary = primaryType(types);
  const codes: CodeData[] = [];
  for (const c of f.codes) {
    const t = types.find((x) => x.key === c.type);
    const norm = normalizeCode(c.value);
    if (!t || !matchesPattern(t, norm)) {
      throw new AppError('CATALOG_CODE_INVALID', { details: { type: c.type, value: c.value } });
    }
    codes.push({
      kind: 'STANDARD',
      typeKey: t.key,
      brand: null,
      value: c.value.trim(),
      norm,
      digits: codeDigits(norm),
      position: codes.length,
    });
  }
  for (const b of f.brandCodes) {
    const norm = normalizeCode(b.code);
    if (!norm)
      throw new AppError('CATALOG_CODE_INVALID', { details: { brand: b.brand, value: b.code } });
    codes.push({
      kind: 'BRAND',
      typeKey: null,
      brand: b.brand.trim(),
      value: b.code.trim(),
      norm,
      digits: codeDigits(norm),
      position: codes.length,
    });
  }
  const seenOe = new Set<string>();
  for (const oe of f.oeNumbers) {
    const norm = normalizeCode(oe);
    if (norm.length < 4) throw new AppError('CATALOG_OE_TOO_SHORT', { details: { value: oe } });
    if (seenOe.has(norm)) continue;
    seenOe.add(norm);
    codes.push({
      kind: 'OE',
      typeKey: null,
      brand: null,
      value: oe.trim(),
      norm,
      digits: codeDigits(norm),
      position: codes.length,
    });
  }
  const hasPrimary = codes.some((c) => c.kind === 'STANDARD' && c.typeKey === primary?.key);
  if (!hasPrimary && !codes.some((c) => c.kind === 'BRAND'))
    throw new AppError('CATALOG_CARD_NEEDS_CODE');
  if (f.positionCode) {
    const positions = await getSetting('catalog.positions');
    if (!positions.some((p) => p.code === f.positionCode))
      throw validationError({ positionCode: ['INVALID'] });
  }
  const vehicles: string[] = [];
  const seenV = new Set<string>();
  for (const v of f.vehicles) {
    const k = toSearchText(v);
    if (!k || seenV.has(k)) continue;
    seenV.add(k);
    vehicles.push(v.trim());
  }
  const note = f.note?.trim() || null;
  const searchText = toSearchText(
    ...vehicles,
    ...codes.flatMap((c) => (c.kind === 'BRAND' ? [c.brand, c.value, c.norm] : [c.value, c.norm])),
    note,
  );
  return { codes, vehicles, note, searchText, primaryKey: primary?.key ?? null };
}

/** Dublikat ogohlantirishi (8.9.5): boshqa kartochkada shu asosiy kod. */
async function duplicateWarnings(
  db: Tx,
  cardId: string,
  primaryKey: string | null,
  codes: CodeData[],
) {
  const norms = codes
    .filter((c) => c.kind === 'STANDARD' && c.typeKey === primaryKey)
    .map((c) => c.norm);
  if (!norms.length) return [];
  const rows = await db.$queryRaw<Array<{ cardId: string }>>`
    SELECT DISTINCT c."cardId" FROM "CatalogCode" c JOIN "CatalogCard" k ON k.id = c."cardId"
    WHERE c.kind = 'STANDARD' AND c."typeKey" = ${primaryKey} AND c.norm = ANY(${norms}::text[])
      AND k."deletedAt" IS NULL AND k.id <> ${cardId}::uuid`;
  return rows.map((r) => ({ code: 'CATALOG_CARD_DUPLICATE_CODE', cardId: r.cardId }));
}

async function attachImages(tx: Tx, cardId: string, imageIds: string[]) {
  const uniq = [...new Set(imageIds)];
  if (uniq.length !== imageIds.length) throw validationError({ imageIds: ['DUPLICATE'] });
  const imgs = uniq.length ? await tx.catalogImage.findMany({ where: { id: { in: uniq } } }) : [];
  if (
    imgs.length !== uniq.length ||
    imgs.some((i) => (i.cardId && i.cardId !== cardId) || i.factoryRowId)
  ) {
    throw validationError({ imageIds: ['INVALID'] });
  }
  // Olib tashlanganlar biriktirilmagan bo'ladi va 24 soatdan keyin tozalanadi (8.9.12).
  await tx.catalogImage.updateMany({
    where: { cardId, id: { notIn: uniq } },
    data: { cardId: null },
  });
  for (const [position, id] of uniq.entries()) {
    await tx.catalogImage.update({ where: { id }, data: { cardId, position } });
  }
}

async function checkBasedRow(id: string | null | undefined) {
  if (!id) return;
  const row = await prisma.catalogFactoryRow.findUnique({
    where: { id },
    select: { isDeleted: true },
  });
  if (!row || row.isDeleted)
    throw new AppError('NOT_FOUND', { details: { basedOnFactoryRowId: id } });
}

async function rowBasedConflict(err: unknown, rowId: string | null | undefined): Promise<never> {
  if (rowId && isUniqueViolation(err) && uniqueViolationTarget(err).includes('based')) {
    const other = await prisma.catalogCard.findFirst({
      where: { basedOnFactoryRowId: rowId, deletedAt: null },
      select: { id: true },
    });
    throw new AppError('CATALOG_ROW_ALREADY_BASED', { details: { cardId: other?.id ?? null } });
  }
  throw err;
}

export async function getCard(actor: Actor, id: string) {
  const l = await loadRows([id], [], { segment: actor.segment, withProducts: true });
  const c = l.cards.get(id);
  const row = c
    ? await prisma.catalogCard.findUnique({ where: { id }, select: { deletedAt: true } })
    : null;
  if (!c || row?.deletedAt) throw new AppError('CATALOG_CARD_NOT_FOUND');
  return c;
}

export async function getFactoryRow(actor: Actor, id: string) {
  const r = await prisma.catalogFactoryRow.findUnique({
    where: { id },
    select: { isDeleted: true },
  });
  if (!r || r.isDeleted) throw new AppError('NOT_FOUND');
  const l = await loadRows([], [id], { segment: actor.segment, withProducts: true });
  const based = await prisma.catalogCard.findFirst({
    where: { basedOnFactoryRowId: id, deletedAt: null },
    select: { id: true },
  });
  return { ...l.factory.get(id)!, basedCard: based };
}

const audit = (codes: CodeData[], vehicles: string[], extra: Record<string, unknown>) => ({
  codes: codes.map((c) => `${c.kind}:${c.typeKey ?? c.brand ?? ''}:${c.value}`),
  vehicles,
  ...extra,
});

/** `POST /catalog/cards` (8.9.5). */
export async function createCard(actor: Actor, body: CatalogCardBody) {
  const types = await activeCodeTypes();
  const p = await prepare(body, types);
  await checkBasedRow(body.basedOnFactoryRowId);
  try {
    const res = await transaction(async (tx) => {
      const card = await tx.catalogCard.create({
        data: {
          positionCode: body.positionCode ?? null,
          note: p.note,
          vehicles: p.vehicles,
          basedOnFactoryRowId: body.basedOnFactoryRowId ?? null,
          searchText: p.searchText,
          createdById: actor.userId,
          codes: { createMany: { data: p.codes } },
        },
      });
      await attachImages(tx, card.id, body.imageIds);
      await writeAudit(tx, meta(actor), {
        action: 'catalog.card.create',
        entityType: 'CatalogCard',
        entityId: card.id,
        after: audit(p.codes, p.vehicles, { basedOnFactoryRowId: card.basedOnFactoryRowId }),
      });
      await publish8(tx, 'catalog.card_created', { cardId: card.id }, SOCKET);
      return { id: card.id, warnings: await duplicateWarnings(tx, card.id, p.primaryKey, p.codes) };
    });
    await invalidateStats();
    return { ...(await getCard(actor, res.id)), warnings: res.warnings };
  } catch (err) {
    return rowBasedConflict(err, body.basedOnFactoryRowId);
  }
}

/** `PATCH /catalog/cards/:id` (8.9.5): `version` bilan (A.5.4). */
export async function patchCard(actor: Actor, id: string, body: CatalogCardPatchBody) {
  const cur = await prisma.catalogCard.findUnique({
    where: { id },
    include: { codes: { orderBy: { position: 'asc' } }, images: { orderBy: { position: 'asc' } } },
  });
  if (!cur || cur.deletedAt) throw new AppError('CATALOG_CARD_NOT_FOUND');
  const codesOf = (k: string) => cur.codes.filter((c) => c.kind === k);
  const fields: CardFields = {
    codes: body.codes ?? codesOf('STANDARD').map((c) => ({ type: c.typeKey!, value: c.value })),
    brandCodes:
      body.brandCodes ?? codesOf('BRAND').map((c) => ({ brand: c.brand!, code: c.value })),
    oeNumbers: body.oeNumbers ?? codesOf('OE').map((c) => c.value),
    vehicles: body.vehicles ?? cur.vehicles,
    positionCode: body.positionCode === undefined ? cur.positionCode : body.positionCode,
    note: body.note === undefined ? cur.note : body.note,
  };
  const types = await activeCodeTypes();
  // O'chirilgan (nofaol) tur kodi kartochkada qolgan bo'lsa ham qayta saqlash mumkin bo'lsin.
  const allTypes = body.codes
    ? types
    : [...types, ...(await prisma.catalogCodeType.findMany({ where: { isActive: false } }))];
  const p = await prepare(fields, allTypes.length ? allTypes : types);
  const basedId =
    body.basedOnFactoryRowId === undefined ? cur.basedOnFactoryRowId : body.basedOnFactoryRowId;
  if (body.basedOnFactoryRowId !== undefined) await checkBasedRow(body.basedOnFactoryRowId);
  try {
    const warnings = await transaction(async (tx) => {
      const n = await tx.catalogCard.updateMany({
        where: { id, version: body.version, deletedAt: null },
        data: {
          positionCode: fields.positionCode ?? null,
          note: p.note,
          vehicles: p.vehicles,
          basedOnFactoryRowId: basedId,
          searchText: p.searchText,
          updatedById: actor.userId,
          version: { increment: 1 },
        },
      });
      if (!n.count) throw new AppError('CONFLICT');
      await tx.catalogCode.deleteMany({ where: { cardId: id } });
      await tx.catalogCode.createMany({ data: p.codes.map((c) => ({ ...c, cardId: id })) });
      if (body.imageIds) await attachImages(tx, id, body.imageIds);
      await writeAudit(tx, meta(actor), {
        action: 'catalog.card.update',
        entityType: 'CatalogCard',
        entityId: id,
        before: audit(cur.codes, cur.vehicles, {
          note: cur.note,
          positionCode: cur.positionCode,
        }),
        after: audit(p.codes, p.vehicles, {
          note: p.note,
          positionCode: fields.positionCode ?? null,
        }),
      });
      await publish8(tx, 'catalog.card_updated', { cardId: id }, SOCKET);
      return duplicateWarnings(tx, id, p.primaryKey, p.codes);
    });
    return { ...(await getCard(actor, id)), warnings };
  } catch (err) {
    return rowBasedConflict(err, basedId);
  }
}

/** `DELETE /catalog/cards/:id` (yumshoq): asoslangan zavod qatori qidiruvga qaytadi. */
export async function deleteCard(actor: Actor, id: string) {
  await transaction(async (tx) => {
    const n = await tx.catalogCard.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: actor.userId, version: { increment: 1 } },
    });
    if (!n.count) throw new AppError('CATALOG_CARD_NOT_FOUND');
    // Rasmlar biriktirilmagan bo'ladi va tozalash ishi ularni o'chiradi (8.9.12).
    await tx.catalogImage.updateMany({ where: { cardId: id }, data: { cardId: null } });
    await writeAudit(tx, meta(actor), {
      action: 'catalog.card.delete',
      entityType: 'CatalogCard',
      entityId: id,
    });
    await publish8(tx, 'catalog.card_deleted', { cardId: id }, SOCKET);
  });
  await invalidateStats();
}

// --- OE bog'lanishlari (8.9.6) ---

export async function createOeLink(actor: Actor, body: CatalogOeLinkBody) {
  const oeNorm = normalizeCode(body.oeValue);
  if (oeNorm.length < 4) throw new AppError('CATALOG_OE_TOO_SHORT');
  const targetNorm = normalizeCode(body.targetValue);
  if (body.targetKind === 'STANDARD') {
    const t = (await activeCodeTypes()).find((x) => x.key === body.targetTypeKey);
    if (!t || !matchesPattern(t, targetNorm)) {
      throw new AppError('CATALOG_CODE_INVALID', {
        details: { type: body.targetTypeKey, value: body.targetValue },
      });
    }
  } else if (!targetNorm) {
    throw new AppError('CATALOG_CODE_INVALID', {
      details: { brand: body.targetBrand, value: body.targetValue },
    });
  }
  try {
    const link = await transaction(async (tx) => {
      const l = await tx.catalogOeLink.create({
        data: {
          oeValue: body.oeValue.trim(),
          oeNorm,
          targetKind: body.targetKind,
          targetTypeKey: body.targetKind === 'STANDARD' ? body.targetTypeKey! : null,
          targetBrand: body.targetKind === 'BRAND' ? body.targetBrand!.trim() : null,
          targetValue: body.targetValue.trim(),
          targetNorm,
          vehicleNote: body.vehicleNote?.trim() || null,
          createdById: actor.userId,
        },
      });
      await writeAudit(tx, meta(actor), {
        action: 'catalog.oe_link.create',
        entityType: 'CatalogOeLink',
        entityId: l.id,
        after: { oeNorm, targetNorm },
      });
      await publish8(tx, 'catalog.oe_link_created', { linkId: l.id, oeNorm }, SOCKET);
      return l;
    });
    await invalidateStats();
    return linkView(link, { id: actor.userId, name: null });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('CATALOG_OE_LINK_EXISTS');
    throw err;
  }
}

export async function deleteOeLink(actor: Actor, id: string) {
  await transaction(async (tx) => {
    const l = await tx.catalogOeLink.findUnique({ where: { id } });
    if (!l) throw new AppError('NOT_FOUND');
    await tx.catalogOeLink.delete({ where: { id } });
    await writeAudit(tx, meta(actor), {
      action: 'catalog.oe_link.delete',
      entityType: 'CatalogOeLink',
      entityId: id,
      before: { oeNorm: l.oeNorm, targetNorm: l.targetNorm },
    });
    await publish8(tx, 'catalog.oe_link_deleted', { linkId: id, oeNorm: l.oeNorm }, SOCKET);
  });
  await invalidateStats();
}

export function linkView(
  l: {
    id: string;
    oeValue: string;
    oeNorm: string;
    targetKind: string;
    targetTypeKey: string | null;
    targetBrand: string | null;
    targetValue: string;
    vehicleNote: string | null;
    createdAt: Date;
    createdById: string;
  },
  createdBy: { id: string; name: string | null },
) {
  return {
    id: l.id,
    oe: l.oeValue,
    oeNorm: l.oeNorm,
    target:
      l.targetKind === 'STANDARD'
        ? { typeKey: l.targetTypeKey, value: l.targetValue }
        : { brand: l.targetBrand, value: l.targetValue },
    vehicleNote: l.vehicleNote,
    createdBy,
    createdAt: l.createdAt,
  };
}
