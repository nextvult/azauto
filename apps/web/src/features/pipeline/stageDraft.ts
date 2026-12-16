import { STAGE_ROLES, stagesPutBody, type StageRole, type StagesPutBody } from '@azauto/shared';
import type { PipelineStage } from '@/app/bootQueries';
import { uuid } from '@/lib/uuid';

/**
 * Voronka tahriri qoralamasi (1.3, manba 4.1). Qoralama sof ma'lumot: tartib massivdagi joylashuv
 * bilan, saqlash butun ro'yxat bilan (`PUT /pipeline/stages`). Qator `key`i — mahalliy (yangi qatorda
 * `id` yo'q), React ro'yxati va xato ko'rsatish uchun.
 */

export const STAGE_NAME_MAX = 50; // stagesPutBody: nameUz/nameRu 1..50
export const MAX_STAGES = 50; // stagesPutBody: 1..50
export const DEFAULT_STAGE_COLOR = '#888888'; // manba 4.1: yangi bosqich kulrang
export const STAGE_ROLE_OPTIONS = STAGE_ROLES;

export type StageRow = {
  key: string;
  /** Serverdagi bosqich; yangi qatorda yo'q. */
  id?: string;
  nameUz: string;
  nameRu: string;
  color: string;
  role: StageRole | null;
};

export type RowErrors = { nameUz?: 'required' | 'tooLong'; nameRu?: 'tooLong' };

export function fromStages(stages: readonly PipelineStage[]): StageRow[] {
  return [...stages]
    .sort((a, b) => a.position - b.position)
    .map((s) => ({
      key: s.id,
      id: s.id,
      nameUz: s.nameUz,
      nameRu: s.nameRu ?? '',
      color: s.color,
      role: s.role,
    }));
}

/** F.12.1: bosqich nomi joriy tilda; ruscha bo'sh bo'lsa o'zbekcha (1.3.4). */
export function stageDisplayName(
  stage: Pick<PipelineStage, 'nameUz' | 'nameRu'>,
  lang: string,
): string {
  return lang.startsWith('ru') && stage.nameRu ? stage.nameRu : stage.nameUz;
}

/** Manba 4.1: «+ Bosqich qo'shish» — standart nom bilan, kulrang. */
export function newRow(nameUz: string): StageRow {
  return { key: uuid(), nameUz, nameRu: '', color: DEFAULT_STAGE_COLOR, role: null };
}

export function moveRow(rows: readonly StageRow[], index: number, dir: -1 | 1): StageRow[] {
  const to = index + dir;
  if (to < 0 || to >= rows.length) return [...rows];
  const next = [...rows];
  const [row] = next.splice(index, 1);
  next.splice(to, 0, row!);
  return next;
}

export function updateRow(
  rows: readonly StageRow[],
  key: string,
  patch: Partial<Omit<StageRow, 'key' | 'id'>>,
): StageRow[] {
  return rows.map((r) => (r.key === key ? { ...r, ...patch } : r));
}

/** Rol bir segmentda bitta bosqichda bo'ladi (1.3.2): boshqa qatorda band rollar. */
export function usedRoles(rows: readonly StageRow[], exceptKey: string): Set<StageRole> {
  return new Set(rows.filter((r) => r.key !== exceptKey && r.role).map((r) => r.role as StageRole));
}

export function validateRows(rows: readonly StageRow[]): Map<string, RowErrors> {
  const out = new Map<string, RowErrors>();
  for (const r of rows) {
    const errors: RowErrors = {};
    const uz = r.nameUz.trim();
    if (uz.length === 0) errors.nameUz = 'required';
    else if (uz.length > STAGE_NAME_MAX) errors.nameUz = 'tooLong';
    if (r.nameRu.trim().length > STAGE_NAME_MAX) errors.nameRu = 'tooLong';
    if (errors.nameUz || errors.nameRu) out.set(r.key, errors);
  }
  return out;
}

/** `PUT` tanasi: shared sxema bilan tekshiriladi va normallashtiriladi (trim, rang). */
export function toBody(rows: readonly StageRow[]): StagesPutBody {
  return stagesPutBody.parse({
    stages: rows.map((r) => ({
      ...(r.id ? { id: r.id } : {}),
      nameUz: r.nameUz,
      nameRu: r.nameRu.trim() === '' ? null : r.nameRu,
      color: r.color,
      role: r.role,
    })),
  });
}

function signature(rows: readonly StageRow[]): string {
  return JSON.stringify(
    rows.map((r) => [
      r.id ?? null,
      r.nameUz.trim(),
      r.nameRu.trim(),
      r.color.toLowerCase(),
      r.role,
    ]),
  );
}

export function isDirty(rows: readonly StageRow[], stages: readonly PipelineStage[]): boolean {
  return signature(rows) !== signature(fromStages(stages));
}
