import type { CustomFieldsPutBody, CustomFieldType, Segment } from '@azauto/shared';
import type { CustomField } from '@/app/bootQueries';
import { uuid } from '@/lib/uuid';

// «Mijoz maydonlari» tahrir modeli (manba 4.10, TZ 1.10). Sof funksiyalar. Cheklovlar shared'dagi
// `customFieldsPutBody` va backend `saveFieldDefs` bilan bir xil: nom ≤ 60, `SELECT` da 1–100 ta
// takrorsiz variant (har biri 1–100 belgi), jami ≤ 200 maydon; nomsiz qatorlar tashlab yuboriladi.

export const LIMITS = { name: 60, option: 100, options: 100, fields: 200 } as const;

export type FieldRow = {
  /** Faqat React `key` va xato manzili uchun. */
  uid: string;
  /** Saqlangan maydon; yangi qatorda yo'q. */
  id?: string;
  /** `null` — ikkala segment uchun. */
  segment: Segment | null;
  name: string;
  type: CustomFieldType;
  options: string[];
};

export function rowsFromDefs(defs: readonly CustomField[]): FieldRow[] {
  return [...defs]
    .sort((a, b) => a.position - b.position)
    .map((d) => ({
      uid: d.id,
      id: d.id,
      segment: d.segment,
      name: d.name,
      type: d.type,
      options: [...d.options],
    }));
}

export function newRow(over: Partial<Pick<FieldRow, 'name' | 'type'>> = {}): FieldRow {
  return { uid: uuid(), segment: null, name: '', type: 'TEXT', options: [], ...over };
}

export function moveRow(rows: readonly FieldRow[], index: number, delta: -1 | 1): FieldRow[] {
  const to = index + delta;
  if (index < 0 || index >= rows.length || to < 0 || to >= rows.length) return [...rows];
  const next = [...rows];
  const [item] = next.splice(index, 1);
  next.splice(to, 0, item!);
  return next;
}

export function updateRow(
  rows: readonly FieldRow[],
  uid: string,
  patch: Partial<FieldRow>,
): FieldRow[] {
  return rows.map((r) => (r.uid === uid ? { ...r, ...patch } : r));
}

export function removeRow(rows: readonly FieldRow[], uid: string): FieldRow[] {
  return rows.filter((r) => r.uid !== uid);
}

/**
 * Variant qo'shish (manba 4.10: «vergul bilan yoki Enter»): vergul bilan bir nechta, bo'shlar va
 * takrorlar tashlanadi, uzunlik va soni chegaralanadi.
 */
export function addOptions(options: readonly string[], raw: string): string[] {
  const out = [...options];
  for (const part of raw.split(',')) {
    const v = part.trim().slice(0, LIMITS.option);
    if (v && !out.includes(v) && out.length < LIMITS.options) out.push(v);
  }
  return out;
}

/** Saqlanadigan qatorlar: nomsizlari tashlanadi (backend ham shunday, 1.10.5). */
export function namedRows(rows: readonly FieldRow[]): FieldRow[] {
  return rows.filter((r) => r.name.trim().length > 0);
}

export type RowErrorCode = 'TOO_LONG' | 'OPTIONS_REQUIRED' | 'TOO_MANY' | 'SERVER';
/** Kalit: `${uid}.name` | `${uid}.options` | `form`. */
export type RowErrors = Record<string, RowErrorCode>;

export function validateRows(rows: readonly FieldRow[]): RowErrors {
  const errors: RowErrors = {};
  const named = namedRows(rows);
  if (named.length > LIMITS.fields) errors.form = 'TOO_MANY';
  for (const r of named) {
    if (r.name.trim().length > LIMITS.name) errors[`${r.uid}.name`] = 'TOO_LONG';
    if (r.type === 'SELECT' && r.options.length === 0)
      errors[`${r.uid}.options`] = 'OPTIONS_REQUIRED';
  }
  return errors;
}

/** `PUT /custom-fields` tanasi: tartib — massiv tartibi (backend `position` ni shundan oladi). */
export function toBody(rows: readonly FieldRow[]): CustomFieldsPutBody {
  return {
    fields: namedRows(rows).map((r) => ({
      ...(r.id ? { id: r.id } : {}),
      segment: r.segment,
      name: r.name.trim(),
      type: r.type,
      ...(r.type === 'SELECT' ? { options: r.options } : {}),
    })),
  };
}

/** Saqlanmagan o'zgarish bormi (tana darajasida solishtiriladi: nomsiz bo'sh qator o'zgarish emas). */
export function isDirty(rows: readonly FieldRow[], defs: readonly CustomField[]): boolean {
  return JSON.stringify(toBody(rows)) !== JSON.stringify(toBody(rowsFromDefs(defs)));
}

/**
 * Backend `VALIDATION_ERROR.details.fields` (`fields.3.options`) → qator xatosi. Indeks nomli
 * qatorlar ro'yxatiga tegishli (backend nomsizlarini oldin tashlaydi).
 */
export function rowErrorsFromDetails(details: unknown, rows: readonly FieldRow[]): RowErrors {
  const out: RowErrors = {};
  if (typeof details !== 'object' || details === null) return out;
  const fields = (details as { fields?: unknown }).fields;
  if (typeof fields !== 'object' || fields === null) return out;
  const named = namedRows(rows);
  for (const path of Object.keys(fields)) {
    const m = /^fields\.(\d+)\.(\w+)/.exec(path);
    const row = m ? named[Number(m[1])] : undefined;
    if (row && m) out[`${row.uid}.${m[2] === 'options' ? 'options' : 'name'}`] = 'SERVER';
    else out.form = 'SERVER';
  }
  return out;
}
