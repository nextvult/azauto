import type { AuditEntry } from './types';

export type FieldRow = {
  field: string;
  before: unknown;
  after: unknown;
  hasBefore: boolean;
  hasAfter: boolean;
};

/** `before`/`after` obyektlaridan maydon qatorlari (backend faqat o'zgargan maydonlarni yozadi). */
export function buildFieldRows(entry: Pick<AuditEntry, 'before' | 'after'>): FieldRow[] {
  const keys = new Set([...Object.keys(entry.before ?? {}), ...Object.keys(entry.after ?? {})]);
  return [...keys].map((field) => ({
    field,
    before: entry.before?.[field],
    after: entry.after?.[field],
    hasBefore: entry.before !== null && field in entry.before,
    hasAfter: entry.after !== null && field in entry.after,
  }));
}

/** Tafsilot ochiladimi: faqat eski/yangi qiymat bo'lsa. */
export function hasDetail(entry: Pick<AuditEntry, 'before' | 'after'>): boolean {
  return entry.before !== null || entry.after !== null;
}
