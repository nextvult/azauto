import type { Locale, Permission, Segment } from '@azauto/shared';
import type { ZodType } from 'zod';
import type { ServiceActor } from './actor.js';

/**
 * 7-modul registrlari (S.2.9). Registr shu yerda, ishlovchi (`DataJob` oqimi) 7-modulda quriladi.
 * Hozircha faqat CSV import/eksport ta'rifi: 1-modul `CLIENTS` handler'ini ro'yxatdan o'tkazadi.
 */
export type ImportRowResult = 'CREATED' | 'UPDATED' | 'SKIPPED';

/** Qator xatosi (7.9.1): kod va ustun nomi hisobotga yoziladi. */
export class DataRowError extends Error {
  constructor(
    readonly code: string,
    readonly field?: string,
  ) {
    super(code);
    this.name = 'DataRowError';
  }
}

export interface DataEntityHandler<Opts = unknown> {
  entity: string;
  importPermission: Permission;
  exportPermission: Permission;
  columns: { key: string; aliases: string[]; required: boolean; description: string }[];
  optionsSchema: ZodType<Opts>;
  /** Kursor bilan 1000 tadan. */
  exportRows(ctx: {
    segment: Segment;
    actor: ServiceActor;
    filters: unknown;
  }): AsyncIterable<Record<string, string>[]>;
  importRow(
    row: Record<string, string>,
    ctx: { segment: Segment; actor: ServiceActor; opts: Opts; dryRun: boolean; jobId?: string },
  ): Promise<ImportRowResult>;
}

const dataEntities = new Map<string, DataEntityHandler<never>>();

export function registerDataEntity<Opts>(handler: DataEntityHandler<Opts>): void {
  dataEntities.set(handler.entity, handler as unknown as DataEntityHandler<never>);
}

export function getDataEntity(entity: string): DataEntityHandler<unknown> | undefined {
  return dataEntities.get(entity);
}

// --- Tozalash ishlari (S.2.9). Ishga tushiruvchi va jurnal 7-modulda; hozircha egasi modul o'zi
// rejalashtiradi va `cleanupReport` natijani xotirada saqlaydi. ---

export interface CleanupJobDef {
  key: string;
  module: number;
  everyHours: number;
  description: string;
}

const cleanupJobs = new Map<string, CleanupJobDef>();
const cleanupResults = new Map<string, { at: Date; deleted: number; error?: string }>();

export function registerCleanupJob(def: CleanupJobDef): void {
  cleanupJobs.set(def.key, def);
}

export function listCleanupJobs(): CleanupJobDef[] {
  return [...cleanupJobs.values()];
}

export function cleanupReport(
  key: string,
  result: { deleted: number; error?: string },
): Promise<void> {
  cleanupResults.set(key, { at: new Date(), ...result });
  return Promise.resolve();
}

export function lastCleanupResult(key: string) {
  return cleanupResults.get(key) ?? null;
}

// --- Chop etish (S.2.9, 7.10.1). Ishga tushiruvchi (`PrintJob`, `print` navbati) 7-modulda; modullar
// o'z hujjat turini shu yerda ro'yxatdan o'tkazadi (4-modul: `PRICE_LIST`). ---

export interface Printable<P = unknown> {
  type: string;
  permission: Permission;
  paramsSchema: ZodType<P>;
  build(
    params: P,
    ctx: { actor: ServiceActor; segment: Segment; locale: Locale },
  ): Promise<{ html: string; filename: string; pageSize?: 'A4' | 'A5'; landscape?: boolean }>;
}

const printables = new Map<string, Printable<never>>();

/**
 * Hujjat turi bitta egaga tegishli (7.10.1): takroriy `type` jimgina ustidan yozilmaydi, xato.
 * Qaytgan funksiya ro'yxatdan chiqaradi (`registerClientMergeHook` dagidek; testlar uchun).
 */
export function registerPrintable<P>(p: Printable<P>): () => void {
  if (printables.has(p.type)) throw new Error(`registerPrintable: "${p.type}" turi allaqachon bor`);
  const entry = p as unknown as Printable<never>;
  printables.set(p.type, entry);
  return () => {
    if (printables.get(p.type) === entry) printables.delete(p.type);
  };
}

export function getPrintable(type: string): Printable<unknown> | undefined {
  return printables.get(type);
}
