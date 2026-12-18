import { join } from 'node:path';
import { env } from '../../config/env.js';

/**
 * Zaxira sozlamasi (7.8.2): faqat `.env` dan, bazadan emas (tiklash paytida ham o'qiladi, maxfiy
 * kalitlar bazada turmaydi). Obyekt o'zgaruvchan: testlar vaqtinchalik papka va soxta tashqi joy
 * bilan almashtiradi (`Object.assign(backupConfig, …)`), ishlab chiqarishda faqat `env`.
 */
export interface BackupConfig {
  enabled: boolean;
  intervalMinutes: number;
  localDir: string | null;
  localKeep: number;
  preRestoreKeep: number;
  passphrase: string | null;
  s3: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKey: string;
    secretKey: string;
    prefix: string;
  } | null;
  remoteKeepDays: number;
  filesMaxMb: number;
  /** `pg_dump`, `pg_restore`, `psql` papkasi; berilmasa PATH dan. */
  pgBinDir: string | null;
  /** Zaxira qilinadigan baza (standart `DATABASE_URL`). */
  databaseUrl: string;
  filesDir: string;
  storageDriver: 'local' | 's3';
  /** `nice`/`ionice` ishlatilsinmi (bo'lmagan tizimda o'chiriladi). */
  lowPriority: boolean;
}

function s3FromEnv(): BackupConfig['s3'] {
  const { BACKUP_S3_ENDPOINT, BACKUP_S3_REGION, BACKUP_S3_BUCKET } = env;
  const { BACKUP_S3_ACCESS_KEY, BACKUP_S3_SECRET_KEY } = env;
  if (
    !BACKUP_S3_ENDPOINT ||
    !BACKUP_S3_REGION ||
    !BACKUP_S3_BUCKET ||
    !BACKUP_S3_ACCESS_KEY ||
    !BACKUP_S3_SECRET_KEY
  ) {
    return null;
  }
  return {
    endpoint: BACKUP_S3_ENDPOINT,
    region: BACKUP_S3_REGION,
    bucket: BACKUP_S3_BUCKET,
    accessKey: BACKUP_S3_ACCESS_KEY,
    secretKey: BACKUP_S3_SECRET_KEY,
    prefix: env.BACKUP_S3_PREFIX,
  };
}

export const backupConfig: BackupConfig = {
  enabled: env.BACKUP_ENABLED,
  intervalMinutes: env.BACKUP_INTERVAL_MINUTES,
  localDir: env.BACKUP_LOCAL_DIR ?? null,
  localKeep: env.BACKUP_LOCAL_KEEP,
  preRestoreKeep: env.BACKUP_PRE_RESTORE_KEEP,
  passphrase: env.BACKUP_ENCRYPTION_PASSPHRASE ?? null,
  s3: s3FromEnv(),
  remoteKeepDays: env.BACKUP_REMOTE_KEEP_DAYS,
  filesMaxMb: env.BACKUP_FILES_MAX_MB,
  pgBinDir: env.BACKUP_PG_BIN_DIR ?? null,
  databaseUrl: env.DATABASE_URL,
  filesDir: env.FILES_DIR,
  storageDriver: env.STORAGE_DRIVER,
  lowPriority: true,
};

export const pgBin = (name: 'pg_dump' | 'pg_restore' | 'psql') =>
  backupConfig.pgBinDir ? join(backupConfig.pgBinDir, name) : name;

/** Muddat: `max(3 soat, 3 × interval)` (7.7.3 `backup.fresh`). */
export const freshLimitMs = () => Math.max(3 * 3600_000, 3 * backupConfig.intervalMinutes * 60_000);
