import type { Locale, Permission, Segment } from '@azauto/shared';
import type { Logger } from 'pino';
import type { ZodType } from 'zod';
import type { getSetting } from '../modules/settings/settings.service.js';
import type { ServiceActor } from './actor.js';
// --- 7-modul ---
import { logger } from './logger.js';
import { prisma } from './prisma.js';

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
  columns: {
    key: string;
    aliases: string[];
    required: boolean;
    description: string;
    // --- 7-modul (7.9.8): `template.csv` namuna qatori uchun qiymat (ixtiyoriy) ---
    sample?: string;
  }[];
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

/**
 * Har tozalash ishi tugagach chaqiriladi (7.11.2). 7-modul: natija `CleanupRun` jurnaliga yoziladi
 * (`core.cleanup` tekshiruvi va `GET /system/cleanup` shundan o'qiydi). Jurnal yozilmasa tozalash
 * ishi buzilmaydi: xato faqat logga tushadi.
 */
export async function cleanupReport(
  key: string,
  result: { deleted: number; error?: string },
): Promise<void> {
  cleanupResults.set(key, { at: new Date(), ...result });
  try {
    await prisma.cleanupRun.create({
      data: { key, deleted: result.deleted, error: result.error?.slice(0, 2000) ?? null },
    });
  } catch (err) {
    logger.error({ err, key }, 'cleanupReport: jurnal yozilmadi');
  }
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

// --- Tizim holati tekshiruvlari (S.2.9, 7.7.2). Ishga tushiruvchi (monitor) 7-modulda; modullar
// o'z tekshiruvini shu yerda ro'yxatdan o'tkazadi. ---

export type CheckStatus = 'OK' | 'WARN' | 'CRIT' | 'OFF';

export interface CheckResult {
  subject?: string;
  status: CheckStatus;
  code: string;
  params?: Record<string, unknown>;
}

export interface HealthCheckCtx {
  now: Date;
  getSetting: typeof getSetting;
  logger: Logger;
}

export interface HealthCheck {
  /** `modul.nom` */
  key: string;
  group: 'core' | 'backup' | 'channels' | 'billing' | 'integrations' | 'phone';
  external: boolean;
  ignorable: boolean;
  timeoutMs?: number;
  run(ctx: HealthCheckCtx): Promise<CheckResult | CheckResult[]>;
}

const healthChecks = new Map<string, HealthCheck>();

/** Takroriy `key` xato; qaytgan funksiya ro'yxatdan chiqaradi (testlar uchun). */
export function registerHealthCheck(check: HealthCheck): () => void {
  if (healthChecks.has(check.key)) {
    throw new Error(`registerHealthCheck: "${check.key}" allaqachon bor`);
  }
  healthChecks.set(check.key, check);
  return () => {
    if (healthChecks.get(check.key) === check) healthChecks.delete(check.key);
  };
}

export function listHealthChecks(): HealthCheck[] {
  return [...healthChecks.values()];
}

// --- Hisobot bo'limlari (S.2.11). Egasi 6-modul (hisobotni u yig'adi); 7, 8, 9-modullar o'z
// bo'limini shu yerda ro'yxatdan o'tkazadi. Registr `lib/`da, chunki 7 va 8-modul 6-moduldan
// oldin quriladi. ---

export type ReportKey = 'daily_summary' | 'morning_plan' | 'team_digest';

export type ReportSectionProvider = (ctx: {
  date: string;
  segment?: Segment;
  userId?: string;
}) => Promise<unknown>;

const reportSections = new Map<string, ReportSectionProvider>();

/** Takroriy (`reportKey`, `sectionKey`) xato; qaytgan funksiya ro'yxatdan chiqaradi. */
export function registerReportSection(
  reportKey: ReportKey,
  sectionKey: string,
  provider: ReportSectionProvider,
): () => void {
  const k = `${reportKey}:${sectionKey}`;
  if (reportSections.has(k)) throw new Error(`registerReportSection: "${k}" allaqachon bor`);
  reportSections.set(k, provider);
  return () => {
    if (reportSections.get(k) === provider) reportSections.delete(k);
  };
}

export function listReportSections(
  reportKey: ReportKey,
): Array<{ sectionKey: string; provider: ReportSectionProvider }> {
  const prefix = `${reportKey}:`;
  return [...reportSections.entries()]
    .filter(([k]) => k.startsWith(prefix))
    .map(([k, provider]) => ({ sectionKey: k.slice(prefix.length), provider }));
}

// --- 7-modul: registrlardan o'qish (faqat qo'shimcha) ---

/** `GET /data/entities` uchun hamma ob'ektlar. */
export function listDataEntities(): DataEntityHandler<unknown>[] {
  return [...dataEntities.values()];
}

/** `GET /print/types` uchun hamma hujjat turlari. */
export function listPrintables(): Printable<unknown>[] {
  return [...printables.values()];
}
