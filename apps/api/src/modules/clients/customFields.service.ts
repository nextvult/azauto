import {
  normalizePhone,
  type CustomFieldsPutBody,
  type CustomFieldType,
  type Segment,
} from '@azauto/shared';
import { metaOf, type Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { advisoryLock, prisma, transaction, type Db } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';

/** Qo'shimcha maydonlar (1.10). Qiymatlar `Client.customFields` JSONB'da. */

export interface FieldDef {
  id: string;
  segment: Segment | null;
  name: string;
  type: CustomFieldType;
  options: string[];
  position: number;
}

const select = {
  id: true,
  segment: true,
  name: true,
  type: true,
  options: true,
  position: true,
} as const;

function toDef(r: {
  id: string;
  segment: Segment | null;
  name: string;
  type: CustomFieldType;
  options: unknown;
  position: number;
}): FieldDef {
  return { ...r, options: Array.isArray(r.options) ? (r.options as string[]) : [] };
}

/** O'chirilmagan ta'riflar. `segment` berilsa — shu segmentga tegishlilari (null = ikkalasi). */
export async function listFieldDefs(segment?: Segment, db: Db = prisma): Promise<FieldDef[]> {
  const rows = await db.customFieldDefinition.findMany({
    where: {
      isDeleted: false,
      ...(segment ? { OR: [{ segment: null }, { segment }] } : {}),
    },
    orderBy: { position: 'asc' },
    select,
  });
  return rows.map(toDef);
}

/** 1.10.5: butun ro'yxat bitta tranzaksiyada; nomsiz qatorlar tashlab yuboriladi. */
export async function saveFieldDefs(actor: Actor, body: CustomFieldsPutBody): Promise<FieldDef[]> {
  const items = body.fields.filter((f) => f.name.trim().length > 0);
  for (const [i, f] of items.entries()) {
    if (f.type === 'SELECT') {
      const opts = f.options ?? [];
      if (opts.length < 1) throw validationError({ [`fields.${i}.options`]: ['REQUIRED'] });
      if (new Set(opts).size !== opts.length) {
        throw validationError({ [`fields.${i}.options`]: ['DUPLICATE'] });
      }
    }
  }
  await transaction(async (tx) => {
    await advisoryLock(tx, 'crm:custom-fields');
    const before = await listFieldDefs(undefined, tx);
    const known = new Set(before.map((d) => d.id));
    const keep = new Set<string>();
    for (const [position, f] of items.entries()) {
      const data = {
        segment: f.segment ?? null,
        name: f.name,
        type: f.type,
        options: f.type === 'SELECT' ? (f.options ?? []) : [],
        position,
      };
      if (f.id) {
        if (!known.has(f.id)) throw validationError({ [`fields.${position}.id`]: ['NOT_FOUND'] });
        keep.add(f.id);
        await tx.customFieldDefinition.update({ where: { id: f.id }, data });
      } else {
        await tx.customFieldDefinition.create({ data });
      }
    }
    // 1.10.4: o'chirilgan maydon qiymatlari bazada qoladi, API ularni qaytarmaydi.
    const removed = before.filter((d) => !keep.has(d.id)).map((d) => d.id);
    if (removed.length) {
      await tx.customFieldDefinition.updateMany({
        where: { id: { in: removed } },
        data: { isDeleted: true },
      });
    }
    await writeAudit(tx, metaOf(actor), {
      action: 'customFields.update',
      entityType: 'CustomFieldDefinition',
      before: { fields: before },
      after: { fields: await listFieldDefs(undefined, tx) },
    });
  });
  return listFieldDefs();
}

function invalid(fieldId: string, reason: string): AppError {
  return new AppError('CUSTOM_FIELD_INVALID', { details: { fieldId, reason } });
}

/** 1.10.3: bitta qiymatni tekshirish va normallashtirish. */
function coerce(def: FieldDef, value: unknown): unknown {
  switch (def.type) {
    case 'TEXT':
      if (typeof value !== 'string' || value.length > 1000) throw invalid(def.id, 'TEXT');
      return value;
    case 'NUMBER': {
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (typeof n !== 'number' || !Number.isFinite(n)) throw invalid(def.id, 'NUMBER');
      return n;
    }
    case 'DATE':
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw invalid(def.id, 'DATE');
      }
      if (Number.isNaN(Date.parse(`${value}T00:00:00Z`))) throw invalid(def.id, 'DATE');
      return value;
    case 'SELECT':
      if (typeof value !== 'string' || !def.options.includes(value)) {
        throw invalid(def.id, 'SELECT');
      }
      return value;
    case 'PHONE': {
      const p = typeof value === 'string' ? normalizePhone(value) : null;
      if (!p) throw invalid(def.id, 'PHONE');
      return p.e164;
    }
    case 'BOOLEAN':
      if (typeof value !== 'boolean') throw invalid(def.id, 'BOOLEAN');
      return value;
  }
}

/**
 * Qisman yangilash qiymatlari (`null` — kalitni o'chirish). Natija: qo'shiladigan qiymatlar va
 * o'chiriladigan kalitlar. `strict = false` (lid kelganda) — noto'g'ri qiymat tashlab yuboriladi.
 */
export async function validateCustomFields(
  values: Record<string, unknown>,
  segment: Segment,
  opts: { strict: boolean; db?: Db } = { strict: true },
): Promise<{ set: Record<string, unknown>; remove: string[] }> {
  const defs = new Map((await listFieldDefs(segment, opts.db)).map((d) => [d.id, d]));
  const set: Record<string, unknown> = {};
  const remove: string[] = [];
  for (const [id, value] of Object.entries(values)) {
    const def = defs.get(id);
    try {
      if (!def) throw invalid(id, 'UNKNOWN_FIELD');
      if (value === null) remove.push(id);
      else set[id] = coerce(def, value);
    } catch (err) {
      if (opts.strict) throw err;
    }
  }
  return { set, remove };
}

/** API javobi uchun: faqat o'chirilmagan ta'riflar qiymatlari (1.10.4). */
export function visibleCustomFields(values: unknown, defs: FieldDef[]): Record<string, unknown> {
  const src = (values && typeof values === 'object' ? values : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const d of defs) if (d.id in src) out[d.id] = src[d.id];
  return out;
}

/** JSONB qisman yangilash natijasi (`||` va kalitni o'chirish). */
export function mergeCustomFields(
  current: unknown,
  patch: { set: Record<string, unknown>; remove: string[] },
): Record<string, unknown> {
  const next = { ...((current ?? {}) as Record<string, unknown>), ...patch.set };
  for (const k of patch.remove) delete next[k];
  return next;
}
