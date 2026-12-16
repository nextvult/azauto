import type { z } from 'zod';
import type { categoriesPutBody, warehousesPutBody } from '@azauto/shared';
import { metaOfAny, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { advisoryLock, isUniqueViolation, prisma, withTx, type Tx } from '../../lib/prisma.js';
import { uuidv7 } from '../../lib/uuid.js';
import { writeAudit } from '../audit/audit.service.js';
import { publishSales, CATALOG_ROOMS } from './sales.events.js';

/** Ma'lumotnomalar: brend, tovar turi, ombor (4.5.1, 4.5.3). */

type Opts = { tx?: Tx };

export const normalizeBrandName = (name: string) => name.trim().replace(/\s+/g, ' ').toUpperCase();

// --- Brendlar ---

export async function listBrands() {
  return prisma.brand.findMany({ orderBy: { name: 'asc' } });
}

/** Nomi bo'yicha topadi, yo'q bo'lsa yaratadi (tovar yaratish, CSV, 1C). */
export async function ensureBrand(tx: Tx, name: string): Promise<{ id: string; name: string }> {
  const n = normalizeBrandName(name);
  const found = await tx.brand.findUnique({ where: { name: n }, select: { id: true, name: true } });
  if (found) return found;
  // Parallel tranzaksiya shu nomni yozayotgan bo'lsa noyoblik xatosi tranzaksiyani buzmasin:
  // `ON CONFLICT DO NOTHING` (u commit'ni kutadi), keyin qayta o'qiladi.
  await tx.$executeRaw`INSERT INTO "Brand" (id, name) VALUES (${uuidv7()}::uuid, ${n})
    ON CONFLICT (name) DO NOTHING`;
  return tx.brand.findUniqueOrThrow({ where: { name: n }, select: { id: true, name: true } });
}

export async function createBrand(name: string, actor: ServiceActor) {
  const n = normalizeBrandName(name);
  try {
    return await withTx(undefined, async (tx) => {
      if (await tx.brand.findUnique({ where: { name: n } })) throw new AppError('BRAND_NAME_TAKEN');
      const b = await tx.brand.create({ data: { name: n } });
      await writeAudit(tx, metaOfAny(actor), {
        action: 'brand.create',
        entityType: 'Brand',
        entityId: b.id,
        after: { name: b.name },
      });
      return b;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('BRAND_NAME_TAKEN');
    throw err;
  }
}

export async function patchBrand(
  id: string,
  input: { name?: string; isActive?: boolean },
  actor: ServiceActor,
) {
  try {
    return await withTx(undefined, async (tx) => {
      const before = await tx.brand.findUnique({ where: { id } });
      if (!before) throw new AppError('NOT_FOUND');
      const name = input.name !== undefined ? normalizeBrandName(input.name) : undefined;
      if (name && name !== before.name && (await tx.brand.findUnique({ where: { name } }))) {
        throw new AppError('BRAND_NAME_TAKEN');
      }
      const b = await tx.brand.update({
        where: { id },
        data: {
          ...(name ? { name } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
      await writeAudit(tx, metaOfAny(actor), {
        action: 'brand.update',
        entityType: 'Brand',
        entityId: id,
        before: { name: before.name, isActive: before.isActive },
        after: { name: b.name, isActive: b.isActive },
      });
      if (name && name !== before.name) {
        // Brend nomi qidiruv matniga kiradi (4.5.6).
        const { refreshProductSearch } = await import('./products.service.js');
        const ids = (
          await tx.product.findMany({ where: { brandId: id }, select: { id: true } })
        ).map((p) => p.id);
        await refreshProductSearch(tx, ids);
        await publishSales(tx, 'product.changed', { productIds: ids }, CATALOG_ROOMS);
      }
      return b;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('BRAND_NAME_TAKEN');
    throw err;
  }
}

// --- Tovar turlari ---

export async function listCategories() {
  return prisma.productCategory.findMany({ orderBy: [{ position: 'asc' }, { name: 'asc' }] });
}

/** Nomi bo'yicha topadi, yo'q bo'lsa yaratadi (CSV). */
export async function ensureCategory(tx: Tx, name: string): Promise<{ id: string }> {
  const n = name.trim().replace(/\s+/g, ' ');
  return tx.productCategory.upsert({
    where: { name: n },
    create: { name: n },
    update: {},
    select: { id: true },
  });
}

/**
 * `PUT /product-categories`: butun ro'yxat bitta tranzaksiyada (1.3.5 dagidek). Ro'yxatda yo'q
 * eski turlar o'chirilmaydi (tovar va qoidalar ularga bog'langan), faolsizlantiriladi.
 */
export async function putCategories(body: z.infer<typeof categoriesPutBody>, actor: ServiceActor) {
  const names = body.items.map((i) => i.name.toLowerCase());
  if (new Set(names).size !== names.length) throw new AppError('CATEGORY_NAME_TAKEN');
  try {
    return await withTx(undefined, async (tx) => {
      await advisoryLock(tx, 'sales:categories');
      const existing = await tx.productCategory.findMany();
      const byId = new Map(existing.map((c) => [c.id, c]));
      const keep = new Set<string>();
      // Nomlar almashganda noyoblik to'qnashmasligi uchun avval vaqtinchalik nom.
      for (const it of body.items) {
        if (it.id && !byId.has(it.id)) throw validationError({ id: ['NOT_FOUND'] });
        if (it.id) {
          keep.add(it.id);
          await tx.productCategory.update({ where: { id: it.id }, data: { name: `~${it.id}` } });
        }
      }
      for (const [i, it] of body.items.entries()) {
        const data = { name: it.name, position: it.position ?? i, isActive: it.isActive };
        if (it.id) await tx.productCategory.update({ where: { id: it.id }, data });
        else {
          const c = await tx.productCategory.create({ data });
          keep.add(c.id);
        }
      }
      await tx.productCategory.updateMany({
        where: { id: { notIn: [...keep] } },
        data: { isActive: false },
      });
      const after = await tx.productCategory.findMany({ orderBy: [{ position: 'asc' }] });
      await writeAudit(tx, metaOfAny(actor), {
        action: 'product_category.update',
        entityType: 'ProductCategory',
        before: { items: existing.map((c) => ({ id: c.id, name: c.name, isActive: c.isActive })) },
        after: { items: after.map((c) => ({ id: c.id, name: c.name, isActive: c.isActive })) },
      });
      return after;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('CATEGORY_NAME_TAKEN');
    throw err;
  }
}

// --- Omborlar ---

export async function listWarehouses() {
  return prisma.warehouse.findMany({ orderBy: [{ position: 'asc' }, { code: 'asc' }] });
}

/** Seed (4.5.1.1): ombor bo'lmasa bitta `MAIN` «Asosiy ombor», ikkala segment uchun standart. */
export async function ensureDefaultWarehouse(): Promise<{ id: string }> {
  return withTx(undefined, async (tx) => {
    await advisoryLock(tx, 'sales:warehouses');
    const any = await tx.warehouse.findFirst({
      orderBy: { position: 'asc' },
      select: { id: true },
    });
    if (any) return any;
    return tx.warehouse.create({
      data: { code: 'MAIN', name: 'Asosiy ombor', isDefaultRetail: true, isDefaultWholesale: true },
      select: { id: true },
    });
  });
}

/** Segment uchun standart ombor (4.8.1, 7-tekshiruv; 4.9.1). */
export async function defaultWarehouse(
  db: Tx | typeof prisma,
  segment: 'RETAIL' | 'WHOLESALE',
): Promise<{ id: string; isActive: boolean } | null> {
  return db.warehouse.findFirst({
    where: segment === 'RETAIL' ? { isDefaultRetail: true } : { isDefaultWholesale: true },
    select: { id: true, isActive: true },
  });
}

/** `warehouses.ensure` (4.17.6, 9-modul 1C): kod bo'yicha topadi yoki yaratadi. */
export async function ensureWarehouse(
  code: string,
  name: string,
  opts: Opts = {},
): Promise<{ id: string; code: string }> {
  const c =
    code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, '_')
      .slice(0, 20) || 'WH';
  return withTx(opts.tx, async (tx) => {
    await advisoryLock(tx, 'sales:warehouses');
    const found = await tx.warehouse.findUnique({
      where: { code: c },
      select: { id: true, code: true },
    });
    if (found) return found;
    const last = await tx.warehouse.aggregate({ _max: { position: true } });
    return tx.warehouse.create({
      data: { code: c, name: name.trim() || c, position: (last._max.position ?? 0) + 1 },
      select: { id: true, code: true },
    });
  });
}

/**
 * `PUT /warehouses` (4.5.1.2): butun ro'yxat. Ombor o'chirilmaydi: ro'yxatda yo'q eskisi
 * faolsizlantiriladi. Qoldig'i bor omborni faolsizlantirish → `WAREHOUSE_NOT_EMPTY`; har segmentda
 * aynan bitta faol standart ombor bo'lishi shart → `WAREHOUSE_DEFAULT_REQUIRED`.
 */
export async function putWarehouses(body: z.infer<typeof warehousesPutBody>, actor: ServiceActor) {
  const codes = body.items.map((i) => i.code);
  if (new Set(codes).size !== codes.length) throw validationError({ code: ['DUPLICATE'] });
  for (const flag of ['isDefaultRetail', 'isDefaultWholesale'] as const) {
    const defs = body.items.filter((i) => i[flag]);
    if (defs.length !== 1 || !defs[0]!.isActive) throw new AppError('WAREHOUSE_DEFAULT_REQUIRED');
  }
  return withTx(undefined, async (tx) => {
    await advisoryLock(tx, 'sales:warehouses');
    const existing = await tx.warehouse.findMany();
    const byId = new Map(existing.map((w) => [w.id, w]));
    for (const it of body.items) {
      if (it.id && !byId.has(it.id)) throw validationError({ id: ['NOT_FOUND'] });
    }
    const listed = new Set(body.items.map((i) => i.id).filter(Boolean));
    const deactivating = [
      ...body.items
        .filter((i) => i.id && !i.isActive && byId.get(i.id)!.isActive)
        .map((i) => i.id!),
      ...existing.filter((w) => !listed.has(w.id) && w.isActive).map((w) => w.id),
    ];
    if (deactivating.length) {
      const busy = await tx.productStock.findFirst({
        where: {
          warehouseId: { in: deactivating },
          OR: [{ quantity: { gt: 0 } }, { reserved: { gt: 0 } }],
        },
        select: { warehouseId: true },
      });
      if (busy) {
        throw new AppError('WAREHOUSE_NOT_EMPTY', { details: { warehouseId: busy.warehouseId } });
      }
    }
    // Noyob kod va standart bayroqlar almashganda to'qnashmasligi uchun avval tozalanadi.
    await tx.warehouse.updateMany({ data: { isDefaultRetail: false, isDefaultWholesale: false } });
    for (const it of body.items) {
      if (it.id)
        await tx.warehouse.update({
          where: { id: it.id },
          data: { code: `~${it.id.slice(0, 18)}` },
        });
    }
    for (const [i, it] of body.items.entries()) {
      const data = {
        code: it.code,
        name: it.name,
        position: it.position ?? i,
        isActive: it.isActive,
        isDefaultRetail: it.isDefaultRetail,
        isDefaultWholesale: it.isDefaultWholesale,
      };
      if (it.id) await tx.warehouse.update({ where: { id: it.id }, data });
      else {
        if (existing.some((w) => w.code === it.code && listed.has(w.id) === false)) {
          throw validationError({ code: ['TAKEN'] });
        }
        await tx.warehouse.create({ data });
      }
    }
    await tx.warehouse.updateMany({
      where: { id: { in: existing.filter((w) => !listed.has(w.id)).map((w) => w.id) } },
      data: { isActive: false },
    });
    const after = await tx.warehouse.findMany({ orderBy: [{ position: 'asc' }] });
    await writeAudit(tx, metaOfAny(actor), {
      action: 'warehouse.update',
      entityType: 'Warehouse',
      before: { items: existing.map((w) => ({ id: w.id, code: w.code, isActive: w.isActive })) },
      after: { items: after.map((w) => ({ id: w.id, code: w.code, isActive: w.isActive })) },
    });
    return after;
  });
}
