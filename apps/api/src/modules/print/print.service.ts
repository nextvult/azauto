import '../analytics/analytics.events.js';
import { randomUUID } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { permissionsOf, type Locale, type Segment } from '@azauto/shared';
import { z } from 'zod';
import type { Actor } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { AppError, validationError, zodFields } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { closePdfBrowser, renderHtmlToPdf } from '../../lib/pdf.js';
import { type Prisma, prisma } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { redis } from '../../lib/redis.js';
import { getPrintable, listPrintables, registerPrintable } from '../../lib/registries.js';
import { emitTo, rooms } from '../../lib/socket.js';
import { workDir } from '../../lib/storage.js';
import { localDate } from '../../lib/time.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';
import { printDict } from './i18n/index.js';
import { rulesBookHtml } from './templates/rulesBook.js';

/** Chop etish (7.10): `PrintJob` → `print` navbati → `FILES_DIR/print/{id}.pdf`. */

export const printConfig = {
  /** `build` + PDF uchun umumiy vaqt (7.10.3). Oshsa `PRINT_RENDER_FAILED`, brauzer qayta ochiladi. */
  timeoutMs: 30_000,
  recordRetentionDays: 30,
};

const READ_ALL = 'settings.read' as const;

const filePath = (id: string) => join(workDir('print'), `${id}.pdf`);

function view(j: Awaited<ReturnType<typeof prisma.printJob.findUniqueOrThrow>>) {
  const w = j.params as { params?: unknown };
  return {
    id: j.id,
    type: j.type,
    params: w.params ?? null,
    locale: j.locale,
    status: j.status,
    error: j.error,
    requestedById: j.requestedById,
    createdAt: j.createdAt,
    finishedAt: j.finishedAt,
    expiresAt: j.expiresAt,
  };
}

// --- Qoidalar kitobi (7.10.4) ---

async function rulesBookOf(locale: Locale) {
  const book = await getSetting('print.rulesBook');
  return locale === 'ru' ? book.ru : book.uz;
}

let rulesRegistered = false;
export function registerRulesBook(): void {
  if (rulesRegistered) return;
  rulesRegistered = true;
  registerPrintable({
    type: 'RULES_BOOK',
    permission: 'settings.read',
    paramsSchema: z.object({}).strict(),
    async build(_params, ctx) {
      const part = await rulesBookOf(ctx.locale);
      if (!part.body.trim()) throw new AppError('PRINT_RULES_BOOK_EMPTY');
      const dict = printDict(ctx.locale);
      const [company, logo, tz] = await Promise.all([
        getSetting('company.name'),
        getSetting('company.logoUrl'),
        getCompanyTimezone(),
      ]);
      const date = localDate(new Date(), tz);
      return {
        html: rulesBookHtml({
          title: part.title.trim() || dict.rulesBook,
          body: part.body,
          company: String(company ?? ''),
          logoDataUri: typeof logo === 'string' && logo.startsWith('data:image/') ? logo : null,
          dateLabel: dict.date,
          date,
        }),
        filename: `rules-${date}.pdf`,
        pageSize: 'A4',
      };
    },
  });
}

/** Tur bo'yicha so'rov paytidagi tekshiruv (navbatga qo'yishdan oldin `400`). */
const PRECHECKS: Record<string, (locale: Locale) => Promise<void>> = {
  RULES_BOOK: async (locale) => {
    if (!(await rulesBookOf(locale)).body.trim()) throw new AppError('PRINT_RULES_BOOK_EMPTY');
  },
};

// --- API ---

export function listTypes(actor: Actor) {
  return {
    items: listPrintables()
      .filter((p) => actor.permissions.has(p.permission))
      .map((p) => ({ type: p.type })),
  };
}

export async function createPrintJob(
  actor: Actor,
  i: { type: string; params: unknown; locale?: Locale },
): Promise<{ jobId: string }> {
  const p = getPrintable(i.type);
  if (!p) throw new AppError('PRINT_TYPE_UNKNOWN');
  if (!actor.permissions.has(p.permission)) throw new AppError('FORBIDDEN');
  const parsed = p.paramsSchema.safeParse(i.params ?? {});
  if (!parsed.success) {
    throw validationError(
      Object.fromEntries(
        Object.entries(zodFields(parsed.error)).map(([k, v]) => [`params.${k}`, v]),
      ),
    );
  }
  const locale: Locale =
    i.locale ??
    (await prisma.user.findUnique({ where: { id: actor.userId }, select: { locale: true } }))
      ?.locale ??
    'uz';
  await PRECHECKS[p.type]?.(locale);
  const job = await prisma.printJob.create({
    data: {
      type: p.type,
      params: { segment: actor.segment, params: parsed.data } as Prisma.InputJsonValue,
      locale,
      requestedById: actor.userId,
    },
  });
  await getQueue(QUEUES.print).add(
    'print:render',
    { id: job.id },
    { jobId: job.id, attempts: 1, removeOnComplete: true, removeOnFail: { count: 500 } },
  );
  return { jobId: job.id };
}

async function ownJob(actor: Actor, id: string) {
  const j = await prisma.printJob.findUnique({ where: { id } });
  if (!j) throw new AppError('PRINT_JOB_NOT_FOUND');
  if (j.requestedById !== actor.userId && !actor.permissions.has(READ_ALL)) {
    throw new AppError('FORBIDDEN');
  }
  return j;
}

export async function getPrintJob(actor: Actor, id: string) {
  return view(await ownJob(actor, id));
}

export async function printFile(actor: Actor, id: string) {
  const j = await ownJob(actor, id);
  if (j.status !== 'DONE') {
    if (j.status === 'FAILED') throw new AppError('PRINT_JOB_NOT_FOUND');
    throw new AppError('PRINT_FILE_NOT_READY');
  }
  const path = j.file ? join(workDir('print'), j.file) : null;
  if ((j.expiresAt && j.expiresAt < new Date()) || !path || !existsSync(path)) {
    throw new AppError('PRINT_FILE_EXPIRED');
  }
  return { path, size: (await stat(path)).size, name: `${j.type.toLowerCase()}-${j.id}.pdf` };
}

// --- Worker ---

async function actorOfJob(
  j: { requestedById: string; id: string },
  segment: Segment,
): Promise<Actor> {
  const u = await prisma.user.findUnique({
    where: { id: j.requestedById },
    select: { role: true },
  });
  const role = u?.role ?? 'OPERATOR';
  return {
    userId: j.requestedById,
    sessionId: `print-job:${j.id}`,
    role,
    permissions: u ? permissionsOf(role) : new Set(),
    segment,
    deviceType: 'WEB',
    ip: '',
    requestId: j.id,
  };
}

class RenderTimeout extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      t = setTimeout(() => reject(new RenderTimeout('PRINT_TIMEOUT')), ms);
    }),
  ]).finally(() => clearTimeout(t));
}

export async function runPrintJob(id: string): Promise<{ status: string; error?: string } | null> {
  const lockKey = `lock:printjob:${id}`;
  const token = randomUUID();
  if ((await redis.set(lockKey, token, 'PX', printConfig.timeoutMs * 3, 'NX')) !== 'OK')
    return null;
  try {
    const n = await prisma.printJob.updateMany({
      where: { id, status: { in: ['PENDING', 'RUNNING'] } },
      data: { status: 'RUNNING' },
    });
    if (n.count !== 1) return null;
    const j = await prisma.printJob.findUniqueOrThrow({ where: { id } });
    const w = j.params as { segment: Segment; params: unknown };
    const out = filePath(id);
    let status: 'DONE' | 'FAILED' = 'DONE';
    let error: string | null = null;
    try {
      const p = getPrintable(j.type);
      if (!p) throw new AppError('PRINT_TYPE_UNKNOWN');
      const actor = await actorOfJob(j, w.segment);
      await mkdir(workDir('print'), { recursive: true });
      await withTimeout(
        (async () => {
          const doc = await p.build(p.paramsSchema.parse(w.params ?? {}), {
            actor,
            segment: w.segment,
            locale: j.locale,
          });
          const pdf = await renderHtmlToPdf({
            html: doc.html,
            pageSize: doc.pageSize,
            landscape: doc.landscape,
          });
          await pipeline(pdf, createWriteStream(out, { mode: 0o600 }));
        })(),
        printConfig.timeoutMs,
      );
    } catch (err) {
      status = 'FAILED';
      error = err instanceof AppError && err.code !== 'INTERNAL' ? err.code : 'PRINT_RENDER_FAILED';
      if (err instanceof RenderTimeout) {
        // Osilib qolgan brauzer yopiladi: keyingi ish yangi brauzer bilan.
        await closePdfBrowser().catch(() => undefined);
      } else {
        logger.error({ err, id }, 'print job xato');
      }
      await rm(out, { force: true }).catch(() => undefined);
    }
    const now = new Date();
    const days = await getSetting('print.fileRetentionDays');
    await prisma.printJob.update({
      where: { id },
      data: {
        status,
        error,
        file: status === 'DONE' ? `${id}.pdf` : null,
        finishedAt: now,
        expiresAt: new Date(now.getTime() + days * 86_400_000),
      },
    });
    emitTo(rooms.user(j.requestedById), 'print.job.updated', { jobId: id, status });
    await domainEvents.emit('print.job_finished', {
      jobId: id,
      status,
      requestedById: j.requestedById,
    });
    return { status, ...(error ? { error } : {}) };
  } finally {
    await redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      1,
      lockKey,
      token,
    );
  }
}
