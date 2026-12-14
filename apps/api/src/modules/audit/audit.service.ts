import type { AuditListQuery } from '@azauto/shared';
import type { RequestMeta } from '../../lib/actor.js';
import { Prisma, prisma, type Db } from '../../lib/prisma.js';

/** Maxfiy maydonlar: qiymati hech qachon yozilmaydi (0.8.2). */
export const SECRET_FIELDS = new Set([
  'passwordHash',
  'password',
  'refreshTokenHash',
  'previousTokenHash',
  'token',
]);
export const SECRET_MASK = "[o'zgardi]";

type Plain = Record<string, unknown>;

function normalize(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  return v;
}

/** Faqat o'zgargan maydonlar; maxfiylar niqoblanadi. */
export function diffFields(
  before: Plain | null | undefined,
  after: Plain | null | undefined,
): { before: Plain | null; after: Plain | null; fields: string[] } {
  const b: Plain = {};
  const a: Plain = {};
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  for (const k of keys) {
    const bv = normalize(before?.[k]);
    const av = normalize(after?.[k]);
    if (JSON.stringify(bv) === JSON.stringify(av)) continue;
    if (SECRET_FIELDS.has(k)) {
      if (before) b[k] = SECRET_MASK;
      if (after) a[k] = SECRET_MASK;
      continue;
    }
    if (before && k in before) b[k] = bv ?? null;
    if (after && k in after) a[k] = av ?? null;
  }
  const fields = [...keys].filter((k) => k in a || k in b);
  return { before: before ? b : null, after: after ? a : null, fields };
}

function mask(obj: Plain | null | undefined): Plain | null {
  if (!obj) return null;
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [k, SECRET_FIELDS.has(k) ? SECRET_MASK : normalize(v)]),
  );
}

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: Plain | null;
  after?: Plain | null;
}

const json = (v: Plain | null) => (v === null ? Prisma.DbNull : (v as Prisma.InputJsonValue));

/**
 * Audit yozuvi. Asosiy amal bilan bitta tranzaksiyada chaqiriladi (`db` = `tx`), shunda audit
 * yozilmasa amal ham bekor bo'ladi. `before`/`after` to'liq berilsa ham faqat farq saqlanadi.
 */
export async function writeAudit(db: Db, meta: RequestMeta, entry: AuditEntry): Promise<void> {
  let before: Plain | null;
  let after: Plain | null;
  if (entry.before && entry.after) {
    ({ before, after } = diffFields(entry.before, entry.after));
  } else {
    before = mask(entry.before);
    after = mask(entry.after);
  }
  await db.auditLog.create({
    data: {
      actorId: meta.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      before: json(before),
      after: json(after),
      ip: meta.ip ?? null,
      requestId: meta.requestId ?? null,
    },
  });
}

export async function listAudit(query: AuditListQuery) {
  const where: Prisma.AuditLogWhereInput = {
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.entityId ? { entityId: query.entityId } : {}),
    ...(query.actorId ? { actorId: query.actorId } : {}),
    ...(query.action ? { action: query.action } : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lte: new Date(query.to) } : {}),
          },
        }
      : {}),
    // uuid v7 vaqt bo'yicha o'sadi: kursor = oxirgi id, yangidan eskiga.
    ...(query.cursor ? { id: { lt: query.cursor } } : {}),
  };
  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: { id: 'desc' },
    take: query.limit + 1,
  });
  const items = rows.slice(0, query.limit);
  return { items, nextCursor: rows.length > query.limit ? (items.at(-1)?.id ?? null) : null };
}

/** Worker: saqlash muddati o'tgan yozuvlarni o'chirish (0.8.2). */
export async function purgeAudit(retentionDays: number, now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);
  const { count } = await prisma.auditLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return count;
}
