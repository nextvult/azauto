import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Job } from 'bullmq';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { getQueue, QUEUES } from '../../lib/queue.js';
import { cleanupReport, registerCleanupJob } from '../../lib/registries.js';
import { workDir } from '../../lib/storage.js';
import { backupConfig } from '../backup/backup.config.js';
import { dataAbsPath, dataConfig } from '../data/data.service.js';
import { printConfig } from '../print/print.service.js';
import { getCompanyTimezone, getSetting } from '../settings/settings.service.js';

/**
 * 7-modul tozalash ishlari (7.11.1): faqat yakunlangan ishlarning fayllari va eski yozuvlar.
 * Faol (`QUEUED`, `RUNNING`, `AWAITING_CONFIRM`, `PENDING`) ishning fayli tegilmaydi.
 */

export const CLEANUP_KEYS = {
  dataFiles: '7.dataFiles',
  printFiles: '7.printFiles',
  records: '7.records',
  backup: '7.backup.retention',
} as const;

const DAY = 86_400_000;
const FINAL_DATA = ['DONE', 'FAILED', 'CANCELLED'] as const;

async function removeQuiet(path: string): Promise<boolean> {
  try {
    await rm(path, { force: true });
    return true;
  } catch (err) {
    logger.warn({ err, path }, "cleanup: fayl o'chmadi");
    return false;
  }
}

/** Eksport/import fayllari `expiresAt` dan keyin; `DataJob` yozuvlari 90 kundan keyin. */
export async function cleanupDataFiles(now = new Date()): Promise<number> {
  let deleted = 0;
  // Tekshirilib, tasdiqlanmay qolgan import (`AWAITING_CONFIRM`) muddatdan keyin bekor qilinadi:
  // aks holda yuklangan fayl diskda abadiy qolardi. Fayli shu o'tishda o'chadi.
  const days = await getSetting('data.fileRetentionDays');
  await prisma.dataJob.updateMany({
    where: { status: 'AWAITING_CONFIRM', createdAt: { lt: new Date(now.getTime() - days * DAY) } },
    data: {
      status: 'CANCELLED',
      cancelRequested: true,
      finishedAt: now,
      expiresAt: new Date(now.getTime() - 1),
    },
  });
  const expired = await prisma.dataJob.findMany({
    where: {
      status: { in: [...FINAL_DATA] },
      expiresAt: { lt: now },
      OR: [
        { sourceFile: { not: null } },
        { resultFile: { not: null } },
        { errorsFile: { not: null } },
      ],
    },
    select: { id: true, sourceFile: true, resultFile: true, errorsFile: true },
  });
  for (const j of expired) {
    for (const f of [j.sourceFile, j.resultFile, j.errorsFile]) {
      if (f && (await removeQuiet(dataAbsPath(f)))) deleted += 1;
    }
    await prisma.dataJob.update({
      where: { id: j.id },
      data: { sourceFile: null, resultFile: null, errorsFile: null },
    });
  }
  const old = await prisma.dataJob.deleteMany({
    where: {
      status: { in: [...FINAL_DATA] },
      createdAt: { lt: new Date(now.getTime() - dataConfig.recordRetentionDays * DAY) },
      sourceFile: null,
      resultFile: null,
      errorsFile: null,
    },
  });
  return deleted + old.count;
}

/** PDF fayllari `expiresAt` dan keyin; `PrintJob` yozuvlari 30 kundan keyin. */
export async function cleanupPrintFiles(now = new Date()): Promise<number> {
  let deleted = 0;
  const expired = await prisma.printJob.findMany({
    where: { status: { in: ['DONE', 'FAILED'] }, expiresAt: { lt: now }, file: { not: null } },
    select: { id: true, file: true },
  });
  for (const j of expired) {
    if (j.file && (await removeQuiet(join(workDir('print'), j.file)))) deleted += 1;
    await prisma.printJob.update({ where: { id: j.id }, data: { file: null } });
  }
  const cutoff = new Date(now.getTime() - printConfig.recordRetentionDays * DAY);
  const stale = await prisma.printJob.findMany({
    where: { status: { in: ['DONE', 'FAILED'] }, createdAt: { lt: cutoff }, file: { not: null } },
    select: { id: true, file: true },
  });
  for (const j of stale) if (j.file) await removeQuiet(join(workDir('print'), j.file));
  const old = await prisma.printJob.deleteMany({
    where: { status: { in: ['DONE', 'FAILED'] }, createdAt: { lt: cutoff } },
  });
  return deleted + old.count;
}

/** `BackupRun` 365 kun, `CleanupRun` 90 kun. */
export async function cleanupRecords(now = new Date()): Promise<number> {
  const a = await prisma.backupRun.deleteMany({
    where: { startedAt: { lt: new Date(now.getTime() - 365 * DAY) }, status: { not: 'RUNNING' } },
  });
  const b = await prisma.cleanupRun.deleteMany({
    where: { ranAt: { lt: new Date(now.getTime() - 90 * DAY) } },
  });
  return a.count + b.count;
}

async function reported(key: string, fn: () => Promise<number>): Promise<number> {
  try {
    const deleted = await fn();
    await cleanupReport(key, { deleted });
    return deleted;
  } catch (err) {
    await cleanupReport(key, { deleted: 0, error: String(err) });
    throw err;
  }
}

export async function runCleanup7(now = new Date()) {
  return {
    dataFiles: await reported(CLEANUP_KEYS.dataFiles, () => cleanupDataFiles(now)),
    printFiles: await reported(CLEANUP_KEYS.printFiles, () => cleanupPrintFiles(now)),
    records: await reported(CLEANUP_KEYS.records, () => cleanupRecords(now)),
  };
}

let registered = false;
export function registerCleanup7(): void {
  if (registered) return;
  registered = true;
  registerCleanupJob({
    key: CLEANUP_KEYS.dataFiles,
    module: 7,
    everyHours: 24,
    description: 'Eksport/import fayllari (data.fileRetentionDays) va 90 kunlik DataJob yozuvlari',
  });
  registerCleanupJob({
    key: CLEANUP_KEYS.printFiles,
    module: 7,
    everyHours: 24,
    description: 'PDF fayllari (print.fileRetentionDays) va 30 kunlik PrintJob yozuvlari',
  });
  registerCleanupJob({
    key: CLEANUP_KEYS.records,
    module: 7,
    everyHours: 24,
    description: 'BackupRun (365 kun) va CleanupRun (90 kun) yozuvlari',
  });
  if (backupConfig.enabled) {
    registerCleanupJob({
      key: CLEANUP_KEYS.backup,
      module: 7,
      everyHours: Math.max(1, backupConfig.intervalMinutes / 60),
      description: 'Zaxira nusxalari saqlash muddati (7.8.5), har zaxiradan keyin',
    });
  }
}

export async function scheduleCleanup7(): Promise<void> {
  const tz = await getCompanyTimezone();
  await getQueue(QUEUES.cleanup).upsertJobScheduler(
    'cleanup-7',
    { pattern: '10 3 * * *', tz },
    { name: 'cleanup:7' },
  );
}

export async function processCleanup(job: Job): Promise<unknown> {
  if (job.name !== 'cleanup:7') return null;
  return runCleanup7();
}
