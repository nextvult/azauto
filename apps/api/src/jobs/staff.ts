import type { Job, Worker } from 'bullmq';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { createWorker, getQueue, QUEUES } from '../lib/queue.js';
import { cleanupReport } from '../lib/registries.js';
import { getCompanyTimezone } from '../modules/settings/settings.service.js';
import { flushActivity } from '../modules/staff/activity.js';
import { autoCloseAttendance } from '../modules/staff/attendance.service.js';

/** 5-modul fon ishlari: faollikni bazaga o'tkazish (5.7.4), avtomatik «ketdi» (5.8.5), tozalash (5.7.8). */

export const STAFF_JOBS = {
  flushActivity: 'attendance.flushActivity',
  autoClose: 'attendance.autoClose',
  activityCleanup: 'attendance.activityCleanup',
} as const;

const ACTIVITY_KEEP_DAYS = 400;

export async function scheduleStaff(): Promise<void> {
  const q = getQueue(QUEUES.staff);
  const tz = await getCompanyTimezone();
  await q.upsertJobScheduler(
    STAFF_JOBS.flushActivity,
    { every: 60_000 },
    { name: STAFF_JOBS.flushActivity },
  );
  await q.upsertJobScheduler(
    STAFF_JOBS.autoClose,
    { every: 10 * 60_000 },
    { name: STAFF_JOBS.autoClose },
  );
  await q.upsertJobScheduler(
    STAFF_JOBS.activityCleanup,
    { pattern: '40 3 * * *', tz },
    { name: STAFF_JOBS.activityCleanup },
  );
  // Worker ishga tushganda: o'chiq turgan kunlar darhol yopilsin (5.8.5). Bu safar hamma o'tgan
  // kunlar ko'riladi (`full`); har 10 daqiqalik ish esa faqat oxirgi kunlarni ko'radi.
  await q.add(
    STAFF_JOBS.autoClose,
    { full: true },
    { jobId: `${STAFF_JOBS.autoClose}:start:${Date.now()}` },
  );
}

/** 5.7.8: 400 kundan eski faollik o'chiriladi (belgilar va yopilgan oylar saqlanadi). */
export async function cleanupActivity(now = new Date()): Promise<number> {
  try {
    const cutoff = new Date(now.getTime() - ACTIVITY_KEEP_DAYS * 86_400_000);
    const deleted = await prisma.$executeRaw`
      DELETE FROM "ActivityBucket" WHERE date < ${cutoff.toISOString().slice(0, 10)}::date`;
    await prisma.$executeRaw`
      DELETE FROM "LearnedOfficeNetwork" WHERE date < ${cutoff.toISOString().slice(0, 10)}::date`;
    await cleanupReport('5.activity', { deleted });
    return deleted;
  } catch (err) {
    await cleanupReport('5.activity', { deleted: 0, error: String(err) });
    throw err;
  }
}

export async function processStaff(job: Job): Promise<unknown> {
  switch (job.name) {
    case STAFF_JOBS.flushActivity:
      return flushActivity();
    case STAFF_JOBS.autoClose:
      return autoCloseAttendance({
        full: (job.data as { full?: boolean } | undefined)?.full === true,
      });
    case STAFF_JOBS.activityCleanup:
      return cleanupActivity();
    default:
      logger.warn({ job: job.name }, "staff navbati: noma'lum ish");
      return null;
  }
}

export function startStaffWorkers(): Worker[] {
  // Bitta ish bir vaqtda: flush va autoClose bir-birini kutadi (ikki flush bir kalitni olmaydi).
  return [createWorker(QUEUES.staff, processStaff, { concurrency: 1 })];
}
