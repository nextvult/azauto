import type { Permission, Segment } from '@azauto/shared';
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
