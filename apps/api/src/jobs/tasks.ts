import type { Job, Worker } from 'bullmq';
import { domainEvents } from '../lib/domainEvents.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { createWorker, getQueue, QUEUES } from '../lib/queue.js';
import { cleanupReport } from '../lib/registries.js';
import { emitTo, rooms } from '../lib/socket.js';
import { cleanupNotifications } from '../modules/notifications/notifications.service.js';
import { processPushJob, sendLocalizedPushMany } from '../modules/notifications/push.service.js';
import { getCompanyTimezone } from '../modules/settings/settings.service.js';
import { claimDueTasks, runAutoMaintenance } from '../modules/tasks/reactions.js';

/** 3-modul fon ishlari (3.20). */

export const TASK_JOBS = {
  duePush: 'tasks.duePush',
  autoMaintenance: 'tasks.autoMaintenance',
  notificationsCleanup: 'notifications.cleanup',
} as const;

export async function scheduleTasks(): Promise<void> {
  const q = getQueue(QUEUES.tasks);
  const tz = await getCompanyTimezone();
  await q.upsertJobScheduler(TASK_JOBS.duePush, { every: 60_000 }, { name: TASK_JOBS.duePush });
  await q.upsertJobScheduler(
    TASK_JOBS.autoMaintenance,
    { every: 3600_000 },
    { name: TASK_JOBS.autoMaintenance },
  );
  await q.upsertJobScheduler(
    TASK_JOBS.notificationsCleanup,
    { pattern: '30 3 * * *', tz },
    { name: TASK_JOBS.notificationsCleanup },
  );
}

/**
 * `tasks.duePush` (3.17.6): vazifalar bitta SQL bilan «olinadi» (`SKIP LOCKED`), so'ng har biriga
 * push, `task.due` hodisasi va socket. Ilova ichida qator yaratilmaydi.
 */
export async function runDuePush(): Promise<number> {
  const rows = await claimDueTasks();
  if (!rows.length) return 0;
  const clients = new Map(
    (
      await prisma.client.findMany({
        where: { id: { in: [...new Set(rows.map((r) => r.clientId))] } },
        select: { id: true, name: true },
      })
    ).map((c) => [c.id, c.name]),
  );
  await sendLocalizedPushMany(
    rows.map((r) => ({
      userId: r.ownerId,
      code: 'TASK_DUE',
      params: { client: clients.get(r.clientId) ?? '', text: r.text ?? '' },
      url: `/clients/${r.clientId}`,
      tag: `task:${r.id}`,
    })),
  ).catch((err: unknown) => logger.error({ err }, "tasks.duePush: push navbatga qo'yilmadi"));
  for (const r of rows) {
    await domainEvents.emit('task.due', {
      taskId: r.id,
      clientId: r.clientId,
      ownerId: r.ownerId,
      autoKind: r.autoKind,
      dueAt: r.dueAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      meta: r.meta ?? {},
    });
    emitTo(rooms.user(r.ownerId), 'task.due', { taskId: r.id, clientId: r.clientId });
  }
  const owners = [...new Set(rows.map((r) => rooms.user(r.ownerId)))];
  emitTo([...owners, rooms.admins], 'badges.changed', { keys: ['tasks'] });
  return rows.length;
}

export async function processTasks(job: Job): Promise<unknown> {
  switch (job.name) {
    case TASK_JOBS.duePush:
      return { sent: await runDuePush() };
    case TASK_JOBS.autoMaintenance: {
      try {
        const r = await runAutoMaintenance();
        const deleted = r.inactive + r.reassigned + r.dealClosed + r.trashed;
        await cleanupReport('3.tasks.autoMaintenance', { deleted });
        return r;
      } catch (err) {
        await cleanupReport('3.tasks.autoMaintenance', { deleted: 0, error: String(err) });
        throw err;
      }
    }
    case TASK_JOBS.notificationsCleanup: {
      try {
        const deleted = await cleanupNotifications();
        await cleanupReport('3.notifications', { deleted });
        return { deleted };
      } catch (err) {
        await cleanupReport('3.notifications', { deleted: 0, error: String(err) });
        throw err;
      }
    }
    default:
      logger.warn({ name: job.name }, "noma'lum tasks job");
      return null;
  }
}

/** Worker jarayoni (va testlar) uchun 3-modul worker'lari. */
export function startTaskWorkers(o: { maintenance?: boolean } = {}): Worker[] {
  const workers = [createWorker(QUEUES.push, processPushJob, { concurrency: 20 })];
  if (o.maintenance !== false) {
    workers.push(createWorker(QUEUES.tasks, processTasks, { concurrency: 1 }));
  }
  return workers;
}
