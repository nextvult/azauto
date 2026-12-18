import { getSetting } from '../../settings/settings.service.js';
import { scheduleRuleJob } from '../engine/queues.js';

/**
 * 6.6.8 rejalash (umumiy): `silence_15min` va `awaiting_reply_task` vazifa yaratganda, hamda
 * `task.updated` (`changes.dueAt`) kelganda. Job `overdue_task_alert.{taskId}.{dueAt}`,
 * vaqti `dueAt + automation.overdueAlert.afterMinutes`.
 */
export const OVERDUE_KEY = 'overdue_task_alert';

export const overdueDedupeKey = (taskId: string, dueAt: Date) => `${taskId}.${dueAt.toISOString()}`;

export async function queueOverdueAlert(taskId: string, dueAt: Date): Promise<void> {
  const p = await getSetting('automation.overdueAlert');
  await scheduleRuleJob(
    OVERDUE_KEY,
    overdueDedupeKey(taskId, dueAt),
    new Date(dueAt.getTime() + p.afterMinutes * 60_000),
    { taskId, dueAt: dueAt.toISOString() },
  );
}
