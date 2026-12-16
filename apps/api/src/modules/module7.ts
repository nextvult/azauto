import { domainEvents } from '../lib/domainEvents.js';
import { logger } from '../lib/logger.js';
import { registerAnalyticsReportSections } from './analytics/staff.service.js';
import './analytics/analytics.events.js';
import { enqueueRebuild, scheduleAnalytics } from './analytics/analytics.jobs.js';
import { registerCleanup7, scheduleCleanup7 } from './cleanup/cleanup.service.js';
import { registerBackupChecks } from './monitor/checks/backup.js';
import { registerCoreChecks } from './monitor/checks/core.js';
import { scheduleMonitor } from './monitor/monitor.jobs.js';
import { registerNotificationType } from './notifications/registry.js';
import { notify } from './notifications/notifications.service.js';
import { sendLocalizedPush } from './notifications/push.service.js';
import { registerRulesBook } from './print/print.service.js';
import { listActiveWithPermission } from './users/users.service.js';

/**
 * 7-modul bog'lanishlari (API, worker va testlarda bir xil): tekshiruvlar, hujjat turi,
 * tozalash ishlari, hisobot bo'limlari, bildirishnoma turlari va tinglovchilar (7.13).
 */

let registered = false;

export function registerModule7(): void {
  if (registered) return;
  registered = true;

  registerNotificationType({
    code: 'MONITOR_ALERT',
    audience: 'TARGETED',
    push: true,
    retention: 'LONG',
    sound: 'alert',
  });
  registerNotificationType({
    code: 'DATA_JOB_FINISHED',
    audience: 'TARGETED',
    push: false,
    retention: 'LONG',
  });

  registerCoreChecks();
  registerBackupChecks();
  registerRulesBook();
  registerCleanup7();
  registerAnalyticsReportSections();

  // 7.7.5: CRIT → `monitor.read` egalariga bildirishnoma va push.
  domainEvents.on(
    'monitor.alert_raised',
    async (p) => {
      const users = await listActiveWithPermission('monitor.read');
      const userIds = users.map((u) => u.id);
      if (!userIds.length) return;
      await notify({
        type: 'MONITOR_ALERT',
        userIds,
        data: {
          checkKey: p.checkKey,
          subject: p.subject,
          group: p.group,
          code: p.code,
          params: p.params,
        },
      });
      await sendLocalizedPush(
        userIds,
        'MONITOR_ALERT',
        { check: p.subject ? `${p.checkKey} (${p.subject})` : p.checkKey, code: p.code },
        { url: '/system/status', tag: `monitor:${p.checkKey}:${p.subject}` },
      );
    },
    { mode: 'async', id: '7.monitor.alert' },
  );

  domainEvents.on(
    'data.job_finished',
    async (p) => {
      await notify({
        type: 'DATA_JOB_FINISHED',
        userIds: [p.requestedById],
        data: { jobId: p.jobId, kind: p.kind, entity: p.entity, status: p.status },
      });
    },
    { mode: 'async', id: '7.data.notify' },
  );

  // 7.13: zona o'zgarsa kun chegaralari siljiydi — to'liq qayta hisoblash; jadvallar qayta o'qiladi.
  domainEvents.on(
    'settings.updated',
    async (p) => {
      const keys = new Set(p.keys);
      if (keys.has('company.timezone')) {
        await enqueueRebuild();
        await scheduleAnalytics();
        await scheduleCleanup7();
      }
      if (keys.has('monitor.intervalMinutes')) await scheduleMonitor();
    },
    { mode: 'async', id: '7.settings' },
  );

  logger.debug('7-modul ulandi');
}
