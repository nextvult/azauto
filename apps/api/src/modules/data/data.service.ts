import '../analytics/analytics.events.js';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { permissionsOf, type Permission, type Segment } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { csvLine, CSV_BOM } from '../../lib/csv.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { AppError, validationError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { type Prisma, prisma } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { getDataEntity, listDataEntities, type DataEntityHandler } from '../../lib/registries.js';
import { emitTo, rooms } from '../../lib/socket.js';
import { workDir } from '../../lib/storage.js';
import { getSetting } from '../settings/settings.service.js';

/**
 * CSV import/eksport (7.9). Hamma og'ir ish worker'da, oqim bilan. Ish holati `DataJob` da;
 * worker qulasa `processed` dan davom etadi (qatorlar kalit bo'yicha idempotent).
 */

export const dataConfig = {
  /** Fayldagi ma'lumot qatorlari chegarasi (xotira va vaqt himoyasi). */
  maxRows: 1_000_000,
  /** Xatolar hisobotidagi qatorlar (7.9.6). */
  maxErrorRows: 10_000,
  /** Progress: har N qatorda yoki shuncha ms da. */
  progressEvery: 500,
  progressMs: 2000,
  /** `DataJob` yozuvlari (7.11.1). */
  recordRetentionDays: 90,
};

const ADMIN_PERMISSION: Permission = 'settings.manage';
const isAdmin = (a: Actor) => a.permissions.has(ADMIN_PERMISSION);

type JobRow = Awaited<ReturnType<typeof prisma.dataJob.findUniqueOrThrow>>;

const rel = (sub: 'imports' | 'exports', name: string) => `${sub}/${name}`;
const abs = (relPath: string) => {
  const [sub, ...rest] = relPath.split('/');
  return join(workDir(sub as 'imports' | 'exports'), ...rest);
};

function view(j: JobRow) {
  return {
    id: j.id,
    kind: j.kind,
    entity: j.entity,
    segment: j.segment,
    phase: j.phase,
    status: j.status,
    options: j.options,
    totalRows: j.totalRows,
    processed: j.processed,
    created: j.created,
    updated: j.updated,
    skipped: j.skipped,
    failed: j.failed,
    warnings: publicWarnings(j.warnings),
    error: j.error,
    cancelRequested: j.cancelRequested,
    requestedById: j.requestedById,
    createdAt: j.createdAt,
    startedAt: j.startedAt,
    finishedAt: j.finishedAt,
    expiresAt: j.expiresAt,
    hasResult: !!j.resultFile,
    hasErrors: !!j.errorsFile && j.failed > 0,
  };
}

/** `warnings` ichidagi ichki maydonlar (`_errorsBytes`) tashqariga chiqmaydi. */
function publicWarnings(w: unknown) {
  if (!w || typeof w !== 'object') return null;
  return Object.fromEntries(Object.entries(w).filter(([k]) => !k.startsWith('_')));
}

function requireEntity(entity: string): DataEntityHandler<unknown> {
  const h = getDataEntity(entity);
  if (!h) throw new AppError('DATA_ENTITY_UNKNOWN');
  return h;
}

function requirePerm(actor: Actor, p: Permission) {
  if (!actor.permissions.has(p)) throw new AppError('FORBIDDEN');
}

// --- O'qish ---

export function listEntities(actor: Actor) {
  return {
    items: listDataEntities()
      .filter(
        (h) =>
          actor.permissions.has(h.importPermission) || actor.permissions.has(h.exportPermission),
      )
      .map((h) => ({
        entity: h.entity,
        canImport: actor.permissions.has(h.importPermission),
        canExport: actor.permissions.has(h.exportPermission),
        columns: h.columns,
      })),
  };
}

export function templateCsv(actor: Actor, entity: string): string {
  const h = requireEntity(entity);
  requirePerm(actor, h.importPermission);
  return (
    CSV_BOM + csvLine(h.columns.map((c) => c.key)) + csvLine(h.columns.map((c) => c.sample ?? ''))
  );
}

/** Biror ob'ektga import ruxsati bormi (fayl qabul qilishdan oldin 403). */
export function canImportAny(actor: Actor): boolean {
  return listDataEntities().some((h) => actor.permissions.has(h.importPermission));
}

async function ownJob(actor: Actor, id: string): Promise<JobRow> {
  const j = await prisma.dataJob.findUnique({ where: { id } });
  if (!j) throw new AppError('DATA_JOB_NOT_FOUND');
  if (j.requestedById !== actor.userId && !isAdmin(actor)) throw new AppError('FORBIDDEN');
  return j;
}

export async function getJob(actor: Actor, id: string) {
  return view(await ownJob(actor, id));
}

export async function listJobs(
  actor: Actor,
  q: { entity?: string; kind?: 'IMPORT' | 'EXPORT'; cursor?: string; limit: number },
) {
  const rows = await prisma.dataJob.findMany({
    where: {
      ...(isAdmin(actor) ? {} : { requestedById: actor.userId }),
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.kind ? { kind: q.kind } : {}),
      ...(q.cursor ? { id: { lt: q.cursor } } : {}),
    },
    orderBy: { id: 'desc' },
    take: q.limit + 1,
  });
  const items = rows.slice(0, q.limit).map(view);
  return { items, nextCursor: rows.length > q.limit ? (items.at(-1)?.id ?? null) : null };
}

/** Natija yoki xatolar fayli: tayyor emas → 409; muddati o'tgan / o'chirilgan → 410. */
export async function jobFile(actor: Actor, id: string, which: 'result' | 'errors') {
  const j = await ownJob(actor, id);
  const f = which === 'result' ? j.resultFile : j.errorsFile;
  if (j.expiresAt && j.expiresAt < new Date()) throw new AppError('DATA_FILE_EXPIRED');
  if (!f) {
    if (['DONE', 'FAILED', 'CANCELLED'].includes(j.status) && j.expiresAt) {
      throw new AppError('DATA_FILE_EXPIRED');
    }
    throw new AppError('DATA_JOB_INVALID_STATE');
  }
  const path = abs(f);
  if (!existsSync(path)) throw new AppError('DATA_FILE_EXPIRED');
  return {
    path,
    name: `${j.entity.toLowerCase()}-${which}-${j.id}.csv`,
    size: (await stat(path)).size,
  };
}

// --- Import ---

async function enqueue(id: string, phase: 'VALIDATE' | 'APPLY' | 'EXPORT') {
  await getQueue(QUEUES.data).add(
    phase === 'EXPORT' ? 'data:export' : 'data:import',
    { id, phase },
    { jobId: `${id}-${phase}`, attempts: 2, removeOnComplete: true, removeOnFail: { count: 500 } },
  );
}

/**
 * `POST /data/imports` (7.9.5/1): fayl diskka oqim bilan yoziladi; `data.maxImportMb` dan katta
 * bo'lsa `413`. `DataJob` oldin yaratiladi (ID fayl nomi uchun), xato bo'lsa o'chiriladi.
 */
export async function createImport(
  actor: Actor,
  i: { entity: string; options: unknown; file: Readable; tooLarge: () => boolean },
): Promise<{ jobId: string }> {
  const h = requireEntity(i.entity);
  requirePerm(actor, h.importPermission);
  const parsed = h.optionsSchema.safeParse(i.options ?? {});
  if (!parsed.success) throw validationError({ options: ['INVALID'] });
  const job = await prisma.dataJob.create({
    data: {
      kind: 'IMPORT',
      entity: h.entity,
      segment: actor.segment,
      phase: 'VALIDATE',
      status: 'QUEUED',
      options: parsed.data ?? {},
      requestedById: actor.userId,
    },
  });
  const file = rel('imports', `${job.id}.csv`);
  try {
    await mkdir(workDir('imports'), { recursive: true });
    await pipeline(i.file, createWriteStream(abs(file), { mode: 0o600 }));
    if (i.tooLarge()) throw new AppError('DATA_FILE_TOO_LARGE');
    if ((await stat(abs(file))).size === 0) throw new AppError('DATA_FILE_INVALID');
  } catch (err) {
    await rm(abs(file), { force: true });
    await prisma.dataJob.delete({ where: { id: job.id } });
    throw err;
  }
  await prisma.dataJob.update({ where: { id: job.id }, data: { sourceFile: file } });
  await enqueue(job.id, 'VALIDATE');
  emitUpdated(job.requestedById, job.id);
  return { jobId: job.id };
}

export async function applyImport(actor: Actor, id: string) {
  const j = await ownJob(actor, id);
  requirePerm(actor, requireEntity(j.entity).importPermission);
  const n = await prisma.dataJob.updateMany({
    where: { id, status: 'AWAITING_CONFIRM', kind: 'IMPORT', cancelRequested: false },
    data: {
      phase: 'APPLY',
      status: 'QUEUED',
      processed: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      errorsFile: null,
      error: null,
    },
  });
  if (n.count !== 1) throw new AppError('DATA_JOB_INVALID_STATE');
  await enqueue(id, 'APPLY');
  emitUpdated(j.requestedById, id);
  return view(await prisma.dataJob.findUniqueOrThrow({ where: { id } }));
}

export async function cancelJob(actor: Actor, id: string): Promise<void> {
  const j = await ownJob(actor, id);
  if (j.status === 'CANCELLED') return;
  if (j.status === 'DONE' || j.status === 'FAILED') throw new AppError('DATA_JOB_INVALID_STATE');
  // Navbatda yoki tasdiq kutayotgan ish darhol bekor bo'ladi; ishlayotgani keyingi partiyada.
  const now = new Date();
  const n = await prisma.dataJob.updateMany({
    where: { id, status: { in: ['QUEUED', 'AWAITING_CONFIRM'] } },
    data: {
      status: 'CANCELLED',
      cancelRequested: true,
      finishedAt: now,
      expiresAt: await expiry(now),
    },
  });
  if (n.count === 1) {
    await finished(id);
    return;
  }
  await prisma.dataJob.updateMany({
    where: { id, status: 'RUNNING' },
    data: { cancelRequested: true },
  });
}

// --- Eksport ---

export async function createExport(actor: Actor, i: { entity: string; filters?: unknown }) {
  const h = requireEntity(i.entity);
  requirePerm(actor, h.exportPermission);
  const job = await prisma.dataJob.create({
    data: {
      kind: 'EXPORT',
      entity: h.entity,
      segment: actor.segment,
      phase: 'EXPORT',
      status: 'QUEUED',
      options: { filters: (i.filters ?? null) as Prisma.InputJsonValue },
      requestedById: actor.userId,
    },
  });
  await enqueue(job.id, 'EXPORT');
  emitUpdated(job.requestedById, job.id);
  return { jobId: job.id };
}

// --- Worker ---

async function expiry(now = new Date()): Promise<Date> {
  const days = await getSetting('data.fileRetentionDays');
  return new Date(now.getTime() + days * 86_400_000);
}

function emitUpdated(userId: string, id: string) {
  emitTo(rooms.user(userId), 'data.job.updated', { jobId: id });
}

async function finished(id: string) {
  const j = await prisma.dataJob.findUniqueOrThrow({ where: { id } });
  emitUpdated(j.requestedById, id);
  await domainEvents.emit('data.job_finished', {
    jobId: j.id,
    kind: j.kind,
    entity: j.entity,
    status: j.status,
    requestedById: j.requestedById,
  });
}

/** Ish so'ragan xodim nomidan (ruxsatlari roli bo'yicha). */
export async function jobActor(j: {
  requestedById: string;
  segment: Segment;
  id: string;
}): Promise<Actor> {
  const u = await prisma.user.findUnique({
    where: { id: j.requestedById },
    select: { role: true, isActive: true, deletedAt: true },
  });
  const role = u?.role ?? 'OPERATOR';
  // Bloklangan yoki o'chirilgan xodim nomidan ish davom etmaydi (ruxsatlar bo'sh).
  const active = !!u && u.isActive && !u.deletedAt;
  return {
    userId: j.requestedById,
    sessionId: `data-job:${j.id}`,
    role,
    permissions: active ? permissionsOf(role) : new Set<Permission>(),
    segment: j.segment,
    deviceType: 'WEB',
    ip: '',
    requestId: j.id,
  };
}

async function fail(id: string, code: string, warnings?: Record<string, unknown>) {
  const now = new Date();
  await prisma.dataJob.update({
    where: { id },
    data: {
      status: 'FAILED',
      error: code,
      finishedAt: now,
      expiresAt: await expiry(now),
      ...(warnings ? { warnings: warnings as Prisma.InputJsonValue } : {}),
    },
  });
  await finished(id);
}

/** Ishni olish: faqat kutilgan bosqich va holatda (ikki worker bitta ishni ikki marta boshlamaydi). */
async function claim(id: string, phase: 'VALIDATE' | 'APPLY' | 'EXPORT'): Promise<JobRow | null> {
  const n = await prisma.dataJob.updateMany({
    where: { id, phase, status: { in: ['QUEUED', 'RUNNING'] } },
    data: { status: 'RUNNING' },
  });
  if (n.count !== 1) return null;
  const j = await prisma.dataJob.findUniqueOrThrow({ where: { id } });
  if (!j.startedAt) await prisma.dataJob.update({ where: { id }, data: { startedAt: new Date() } });
  return j;
}

export {
  claim as claimDataJob,
  fail as failDataJob,
  finished as dataJobFinished,
  expiry as dataExpiry,
};
export { abs as dataAbsPath, rel as dataRelPath, emitUpdated as emitDataJobUpdated };

export function logDataError(err: unknown, id: string) {
  logger.error({ err, jobId: id }, 'data job xato');
}
