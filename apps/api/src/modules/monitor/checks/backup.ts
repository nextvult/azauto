import { registerHealthCheck, type HealthCheck } from '../../../lib/registries.js';
import { getState } from '../../analytics/rollup.js';
import { backupConfig, freshLimitMs } from '../../backup/backup.config.js';
import { backupHealth } from '../../backup/backup.service.js';
import { getRemoteStore } from '../../backup/s3.js';

/** Zaxira tekshiruvlari (7.7.3, `group = 'backup'`). Manba `backupHealth` (7.8.7 bilan bir xil). */

export const backupEnabled: HealthCheck = {
  key: 'backup.enabled',
  group: 'backup',
  external: false,
  ignorable: false,
  run: () =>
    Promise.resolve(
      backupConfig.enabled
        ? { status: 'OK', code: 'OK' }
        : { status: 'WARN', code: 'BACKUP_DISABLED' },
    ),
};

export const backupFresh: HealthCheck = {
  key: 'backup.fresh',
  group: 'backup',
  external: false,
  ignorable: false,
  async run({ now }) {
    if (!backupConfig.enabled) return { status: 'OFF', code: 'BACKUP_DISABLED' };
    const h = await backupHealth(now);
    const limit = freshLimitMs();
    if (!h.lastOk) {
      // Zaxira hali yo'q: WARN; muddatdan uzoq tursa CRIT (monitor birinchi ishidan hisoblanadi).
      const first = await getState<string>('monitor.firstRunAt');
      const since = first ? new Date(first) : now;
      return now.getTime() - since.getTime() > limit
        ? { status: 'CRIT', code: 'BACKUP_NEVER' }
        : { status: 'WARN', code: 'BACKUP_NEVER' };
    }
    const at = h.lastOk.finishedAt ?? h.lastOk.startedAt;
    const ageMin = Math.round((now.getTime() - at.getTime()) / 60_000);
    return now.getTime() - at.getTime() > limit
      ? { status: 'CRIT', code: 'BACKUP_STALE', params: { ageMin } }
      : { status: 'OK', code: 'OK', params: { ageMin } };
  },
};

export const backupRemote: HealthCheck = {
  key: 'backup.remote',
  group: 'backup',
  external: false,
  ignorable: false,
  async run({ now }) {
    if (!getRemoteStore()) return { status: 'WARN', code: 'BACKUP_REMOTE_NOT_CONFIGURED' };
    const h = await backupHealth(now);
    if (!h.lastOk) return { status: 'OK', code: 'OK' };
    if (h.lastOk.remoteStatus === 'FAILED') {
      return { status: 'CRIT', code: 'BACKUP_REMOTE_FAILED', params: { error: h.lastOk.error } };
    }
    if (!h.lastRemoteOkAt || now.getTime() - h.lastRemoteOkAt.getTime() > 3 * freshLimitMs()) {
      return { status: 'CRIT', code: 'BACKUP_REMOTE_FAILED', params: { error: 'STALE' } };
    }
    return { status: 'OK', code: 'OK' };
  },
};

export const backupFilesCheck: HealthCheck = {
  key: 'backup.files',
  group: 'backup',
  external: false,
  ignorable: false,
  async run({ now }) {
    const h = await backupHealth(now);
    return h.lastOk && h.lastOk.filesErrors > 0
      ? { status: 'WARN', code: 'BACKUP_FILES_ERRORS', params: { errors: h.lastOk.filesErrors } }
      : { status: 'OK', code: 'OK' };
  },
};

export const BACKUP_CHECKS = [backupEnabled, backupFresh, backupRemote, backupFilesCheck];

export function registerBackupChecks(): Array<() => void> {
  return BACKUP_CHECKS.map((c) => registerHealthCheck(c));
}
