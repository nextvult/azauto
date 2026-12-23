import { registerRealtimeHandlers } from '@/realtime/registry';
import { backupKeys, dataKeys, printKeys, systemKeys } from './keys';

/**
 * 7-modul hodisalari (tz/09 7.13, S.4): tizim holati (`admins` xonasi), zaxira jarayoni va
 * import/eksport, chop etish ishlari (`user:{id}`). Keng prefiks bilan bekor qilinadi (F.5.2.1).
 */
export function registerSettingsOpsRealtime(): () => void {
  return registerRealtimeHandlers({
    'monitor.updated': (_p, ctx) => ctx.invalidate(systemKeys.all),
    'backup.progress': (_p, ctx) => ctx.invalidate(backupKeys.status),
    'backup.finished': (_p, ctx) => {
      ctx.invalidate(backupKeys.all);
      ctx.invalidate(systemKeys.all);
    },
    'data.job.progress': (_p, ctx) => ctx.invalidate(dataKeys.jobs),
    'data.job.updated': (_p, ctx) => ctx.invalidate(dataKeys.jobs),
    'print.job.updated': (p, ctx) => {
      const id = (p as { jobId?: unknown }).jobId;
      if (typeof id === 'string') ctx.invalidate(printKeys.job(id));
    },
  });
}
