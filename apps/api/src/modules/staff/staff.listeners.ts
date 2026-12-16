import { domainEvents } from '../../lib/domainEvents.js';
import { registerCleanupJob } from '../../lib/registries.js';
import { registerShiftProvider } from '../../lib/shift.js';
import { registerStaffPort } from '../../lib/staff.js';
import '../conversations/conv.events.js';
import '../sales/sales.events.js';
import '../tasks/tasks.events.js';
import { recordActivity, recordCall } from './activity.js';
import { getTodayAttendance } from './attendance.service.js';
import { bumpAll, bumpUser } from './payroll.cache.js';
import { invalidateSchedules } from './schedule.cache.js';
import { staffShiftProvider, syncEmployment } from './schedule.service.js';
import './staff.events.js';

/**
 * 5-modul tinglovchilari (5.19.2) va bog'lanish nuqtalari: smena provayderi (S.2.6), `staff`
 * porti (S.3.6), tozalash ishi (S.2.9).
 */

const GEN_ALL_PREFIXES = ['payroll.', 'attendance.', 'company.currency', 'company.timezone'];
const SCHEDULE_PREFIXES = ['staff.', 'company.timezone'];

let registered = false;

export function registerStaff(): void {
  if (registered) return;
  registered = true;
  registerShiftProvider(staffShiftProvider);
  registerStaffPort({ getTodayAttendance, recordActivity });
  registerCleanupJob({
    key: '5.activity',
    module: 5,
    everyHours: 24,
    description: "400 kundan eski faollik qatorlari (ActivityBucket) o'chiriladi (5.7.8)",
  });

  // 5.3.3: xodim holati → jadval versiyasi. Joriy holatga qaraydi: qayta urinish xavfsiz.
  for (const ev of ['user.created', 'user.updated', 'user.deleted'] as const) {
    domainEvents.on(
      ev,
      async (p) => {
        // Yaratilgandagi rol: birinchi versiya yaratilgan kundanmi yoki bugundanmi (5.3.3).
        await syncEmployment(p.userId, 'role' in p ? { createdRole: p.role } : {});
        await bumpUser(p.userId);
      },
      { id: `5.staff.${ev}`, mode: 'async' },
    );
  }

  domainEvents.on(
    'settings.updated',
    async (p) => {
      if (p.keys.some((k) => GEN_ALL_PREFIXES.some((x) => k.startsWith(x)))) await bumpAll();
      if (p.keys.some((k) => SCHEDULE_PREFIXES.some((x) => k.startsWith(x)))) {
        await invalidateSchedules();
      }
    },
    { id: '5.staff.settings', mode: 'afterCommit' },
  );
  domainEvents.on('exchange_rate.changed', () => bumpAll(), {
    id: '5.staff.rate',
    mode: 'afterCommit',
  });
  domainEvents.on('payroll.work_changed', (p) => bumpUser(p.userId, p.month), {
    id: '5.staff.work_changed',
    mode: 'afterCommit',
  });

  // 5.7.6: xabar va qo'ng'iroq faolligi (zonasiz nuqtalar; qo'ng'iroqning har daqiqasi).
  domainEvents.on(
    'message.sent',
    async (p) => {
      if (p.authorType !== 'USER' || !p.userId || p.purpose) return;
      await recordActivity({ userId: p.userId, at: new Date(p.at), kind: 'MESSAGE' });
    },
    { id: '5.staff.message_sent', mode: 'afterCommit' },
  );
  domainEvents.on(
    'call.completed',
    async (p) => {
      if (!p.userId || !(p.talkSec > 0)) return;
      await recordCall(p.userId, new Date(p.startedAt), new Date(p.endedAt));
    },
    { id: '5.staff.call_completed', mode: 'afterCommit' },
  );
}
