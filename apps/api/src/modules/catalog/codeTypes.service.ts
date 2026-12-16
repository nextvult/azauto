import { normalizeCode, type CatalogCodeTypesPutBody } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { prisma, transaction, type Db } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { invalidateStats } from './stats.service.js';

/** Kod turlari (8.9.2): sozlanadigan jadval, faol turlar orasida aynan bitta asosiy. */

export interface CodeType {
  id: string;
  key: string;
  name: string;
  pattern: string | null;
  optionalPrefix: string | null;
  isPrimary: boolean;
  position: number;
  isActive: boolean;
}

/** Umumiy seed (8.9.2): `FMSI` — asosiy, `D` old qo'shimcha, «D va 2–5 raqam, oxirida harf». */
export const DEFAULT_CODE_TYPE = {
  key: 'FMSI',
  name: 'FMSI',
  pattern: '^D[0-9]{2,5}[A-Z]?$',
  optionalPrefix: 'D',
  isPrimary: true,
  position: 0,
  isActive: true,
} as const;

/** Jadval bo'sh bo'lsa standart turni yaratadi (seed qilinmagan yangi baza ham ishlaydi). */
export async function ensureCodeTypes(db: Db = prisma): Promise<void> {
  if (await db.catalogCodeType.count()) return;
  await db.catalogCodeType.createMany({ data: [DEFAULT_CODE_TYPE], skipDuplicates: true });
}

export async function listCodeTypes(db: Db = prisma): Promise<CodeType[]> {
  await ensureCodeTypes(db);
  return db.catalogCodeType.findMany({ orderBy: [{ position: 'asc' }, { key: 'asc' }] });
}

export async function activeCodeTypes(db: Db = prisma): Promise<CodeType[]> {
  return (await listCodeTypes(db)).filter((t) => t.isActive);
}

export function primaryType(types: CodeType[]): CodeType | null {
  return types.find((t) => t.isActive && t.isPrimary) ?? null;
}

/** Normallashgan qiymat tur `pattern`iga mosmi (bo'sh pattern — istalgan). */
export function matchesPattern(t: Pick<CodeType, 'pattern'>, norm: string): boolean {
  if (!norm) return false;
  if (!t.pattern) return true;
  try {
    return new RegExp(t.pattern).test(norm);
  } catch {
    return false;
  }
}

/** `PUT /catalog/code-types` (8.9.2): butun ro'yxat bitta tranzaksiyada. */
export async function putCodeTypes(actor: Actor, body: CatalogCodeTypesPutBody) {
  const keys = body.types.map((t) => t.key);
  if (new Set(keys).size !== keys.length) throw validationError({ types: ['DUPLICATE_KEY'] });
  const primaries = body.types.filter((t) => t.isActive && t.isPrimary);
  if (primaries.length !== 1 || body.types.some((t) => t.isPrimary && !t.isActive)) {
    throw new AppError('CATALOG_PRIMARY_TYPE_INVALID');
  }
  await transaction(async (tx) => {
    // Bir vaqtdagi ikki PUT ketma-ket bajariladi.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('catalog.code_types'))`;
    await ensureCodeTypes(tx);
    const before = await tx.catalogCodeType.findMany();
    const byKey = new Map(before.map((t) => [t.key, t]));
    for (const t of body.types) {
      if (t.id) {
        const ex = before.find((b) => b.id === t.id);
        if (!ex) throw validationError({ types: ['UNKNOWN_ID'] });
        if (ex.key !== t.key) throw validationError({ types: ['KEY_IMMUTABLE'] });
      }
    }
    const inUse = async (key: string) =>
      (await tx.catalogCode.count({ where: { kind: 'STANDARD', typeKey: key } })) > 0 ||
      (await tx.catalogOeLink.count({ where: { targetKind: 'STANDARD', targetTypeKey: key } })) > 0;
    const removed = before.filter((b) => !keys.includes(b.key));
    for (const r of removed) {
      if (await inUse(r.key))
        throw new AppError('CATALOG_CODE_TYPE_IN_USE', { details: { key: r.key } });
    }
    for (const t of body.types) {
      const ex = byKey.get(t.key);
      const pattern = t.pattern?.trim() || null;
      if (ex && (ex.pattern ?? null) !== pattern && (await inUse(t.key))) {
        throw new AppError('CATALOG_CODE_TYPE_IN_USE', { details: { key: t.key } });
      }
    }
    if (removed.length)
      await tx.catalogCodeType.deleteMany({ where: { id: { in: removed.map((r) => r.id) } } });
    // Qisman noyob indeks (`isPrimary`): avval hammasidan olinadi.
    await tx.catalogCodeType.updateMany({ data: { isPrimary: false } });
    for (const [position, t] of body.types.entries()) {
      const data = {
        name: t.name.trim(),
        pattern: t.pattern?.trim() || null,
        optionalPrefix: t.optionalPrefix ? normalizeCode(t.optionalPrefix) : null,
        isPrimary: t.isPrimary,
        isActive: t.isActive,
        position,
      };
      await tx.catalogCodeType.upsert({
        where: { key: t.key },
        create: { key: t.key, ...data },
        update: data,
      });
    }
    await writeAudit(
      tx,
      { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId },
      {
        action: 'catalog.code_types.update',
        entityType: 'CatalogCodeType',
        before: {
          types: before.map((b) => ({
            key: b.key,
            pattern: b.pattern,
            isPrimary: b.isPrimary,
            isActive: b.isActive,
          })),
        },
        after: {
          types: body.types.map((b) => ({
            key: b.key,
            pattern: b.pattern ?? null,
            isPrimary: b.isPrimary,
            isActive: b.isActive,
          })),
        },
      },
    );
  });
  await invalidateStats();
  return listCodeTypes();
}
