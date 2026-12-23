import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';

// `.env` mavjud bo'lsa o'qiladi (test'dan tashqari), lekin tashqaridan berilgan muhit o'zgaruvchilari
// ustun (`loadEnvFile` ularni bosib o'tmaydi). Production'da (Docker) qiymatlar `env_file` orqali beriladi.
if (process.env.NODE_ENV !== 'test' && existsSync('.env')) process.loadEnvFile('.env');

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  JWT_ACCESS_SECRET: z
    .string()
    .refine((s) => Buffer.byteLength(s, 'utf8') >= 32, { error: 'kamida 32 bayt' }),
  ENCRYPTION_KEY: z.string().refine((s) => decodeKey(s)?.length === 32, {
    error: '32 baytli kalit (base64 yoki 64 belgili hex)',
  }),
  WEB_ORIGIN: z
    .string()
    .default('http://localhost:5173')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  TRUST_PROXY: z
    .string()
    .default('false')
    // `false` | `true` | hop soni (`1`) | proxy manzillari (`loopback`, `10.0.0.1, 10.0.0.2`).
    .transform((v): boolean | number | string => {
      const t = v.trim();
      if (/^\d+$/.test(t)) return Number(t);
      if (t === 'true' || t === 'false' || t === '') return t === 'true';
      return t;
    }),
  COOKIE_SECURE: bool.default(true),
  APP_VERSION: z.string().regex(SEMVER).default(pkg.version),
  MIN_CLIENT_VERSION: z.string().regex(SEMVER).optional(),
  // Fayl saqlash (S.2.4, S.7; egasi 0-modul).
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  FILES_DIR: z.string().min(1),
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().min(1).optional(),
  S3_BUCKET: z.string().min(1).optional(),
  S3_ACCESS_KEY: z.string().min(1).optional(),
  S3_SECRET_KEY: z.string().min(1).optional(),
  // 2-modul (S.7): imzolangan fayl havolasi va TEST kanali.
  FILE_URL_SECRET: z
    .string()
    .refine((s) => Buffer.byteLength(s, 'utf8') >= 32, { error: 'kamida 32 bayt' }),
  TEST_CHANNEL_ENABLED: bool.optional(),
  // 3-modul (3.17.1, S.7): Web Push VAPID kalitlari (ixtiyoriy). Yaratish: `pnpm vapid:generate`.
  // Uchalasi birga berilsa Web Push yoqiladi; hech biri berilmasa o'chiq (xatosiz). Qisman — xato.
  VAPID_PUBLIC_KEY: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((s) => base64UrlBytes(s) === 65, { error: '65 baytli base64url kalit' })
      .optional(),
  ),
  VAPID_PRIVATE_KEY: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine((s) => base64UrlBytes(s) === 32, { error: '32 baytli base64url kalit' })
      .optional(),
  ),
  VAPID_SUBJECT: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^(mailto:|https:\/\/)\S+$/, { error: '`mailto:` yoki `https://` bilan boshlanadi' })
      .optional(),
  ),
  // 4-modul (4.13.3, 7.10.3): PDF dvigateli (Playwright + Chromium). Bo'lmasa Playwright o'zi
  // o'rnatgan Chromium ishlatiladi (`playwright install chromium`).
  PDF_CHROMIUM_PATH: z.string().min(1).optional(),
  // --- 7-modul (7.8.2, 7.7.6, S.7): zaxira va tizim holati ---
  BACKUP_ENABLED: bool.default(false),
  BACKUP_INTERVAL_MINUTES: z.coerce.number().int().min(5).default(60),
  BACKUP_LOCAL_DIR: z.string().min(1).optional(),
  BACKUP_LOCAL_KEEP: z.coerce.number().int().min(1).default(24),
  BACKUP_PRE_RESTORE_KEEP: z.coerce.number().int().min(1).default(10),
  BACKUP_ENCRYPTION_PASSPHRASE: z.string().min(16, { error: 'kamida 16 belgi' }).optional(),
  /** HTTPS shart (SigV4 sarlavhasi ochiq tarmoqda ko'rinmasin); HTTP faqat lokal (MinIO) uchun. */
  BACKUP_S3_ENDPOINT: z
    .url()
    .refine(
      (u) =>
        u.startsWith('https://') ||
        /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(u),
      { error: 'HTTPS kerak (HTTP faqat localhost)' },
    )
    .optional(),
  BACKUP_S3_REGION: z.string().min(1).optional(),
  BACKUP_S3_BUCKET: z.string().min(1).optional(),
  BACKUP_S3_ACCESS_KEY: z.string().min(1).optional(),
  BACKUP_S3_SECRET_KEY: z.string().min(1).optional(),
  BACKUP_S3_PREFIX: z.string().default(''),
  BACKUP_REMOTE_KEEP_DAYS: z.coerce.number().int().min(3).default(30),
  BACKUP_FILES_MAX_MB: z.coerce.number().int().min(1).default(300),
  /** `pg_dump`, `pg_restore`, `psql` papkasi (bo'lmasa PATH'dan). Server asosiy versiyasi bilan bir xil. */
  BACKUP_PG_BIN_DIR: z.string().min(1).optional(),
  EXTERNAL_CHECKS_ENABLED: bool.optional(),
  /** 7.12: worker jarayoni qaysi 7-modul navbatlarini oladi (`all` yoki vergul bilan ro'yxat). */
  WORKER_QUEUES: z.string().default('all'),
  /**
   * Worker jarayoni V8 heap chegarasi (MB). `scripts/worker.mjs` uni `--max-old-space-size` qilib
   * beradi: 100 000 qatorli importda chegara bo'lmasa V8 axlatni kech yig'adi va RSS 400 MB ga
   * o'sadi (7.19: < 150 MB). API jarayoniga ta'sir qilmaydi.
   */
  WORKER_MAX_OLD_SPACE_MB: z.coerce.number().int().min(64).max(65_536).default(384),
  // --- 8-modul --- (S.7, 8.3.8): mobil do'kon tokeni (xodim kalitidan boshqa) va CORS.
  // Bo'sh satr (`.env.example`dagi `JWT_SHOP_SECRET=`) «berilmagan» hisoblanadi: server yiqilmaydi,
  // do'kon o'chiq qoladi. `SHOP_ORIGIN` — `WEB_ORIGIN` kabi vergul bilan ro'yxat.
  JWT_SHOP_SECRET: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .refine((s) => Buffer.byteLength(s, 'utf8') >= 32, { error: 'kamida 32 bayt' })
      .optional(),
  ),
  SHOP_ORIGIN: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z
      .string()
      .transform((s) =>
        s
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      )
      .optional(),
  ),
  // --- 6-modul --- (S.7, egasi 9-modul): tashqariga yuborish rejimi. Standart: prod `live`,
  // boshqa muhitlarda `sandbox` (`integrationsMode()`).
  INTEGRATIONS_MODE: z.enum(['live', 'sandbox', 'off']).optional(),
  // --- 9-modul --- (S.7, 9.2.2): webhook manzillari va maxfiy kalitlar almashtirish.
  PUBLIC_BASE_URL: z.url().default('http://localhost:3000'),
  ENCRYPTION_KEY_ID: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,20}$/)
    .default('k1'),
  /** `id:base64` vergul bilan: eski kalitlar (faqat o'qish uchun). */
  ENCRYPTION_KEYS_OLD: z.string().default(''),
});

function emptyToUndefined(v: unknown): unknown {
  return typeof v === 'string' && v.trim() === '' ? undefined : v;
}

function base64UrlBytes(s: string): number {
  return /^[A-Za-z0-9_-]+$/.test(s) ? Buffer.from(s, 'base64url').length : -1;
}

export type Env = z.infer<typeof envSchema>;

export function decodeKey(s: string): Buffer | null {
  if (/^[0-9a-fA-F]{64}$/.test(s)) return Buffer.from(s, 'hex');
  try {
    const b = Buffer.from(s, 'base64');
    return b.length > 0 ? b : null;
  } catch {
    return null;
  }
}

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    // Kalit yetishmasa server ishga tushmaydi (A.6).
    console.error(`Muhit o'zgaruvchilari noto'g'ri:\n${lines.join('\n')}`);
    process.exit(1);
  }
  const data = parsed.data;
  if (
    data.STORAGE_DRIVER === 's3' &&
    !(
      data.S3_ENDPOINT &&
      data.S3_REGION &&
      data.S3_BUCKET &&
      data.S3_ACCESS_KEY &&
      data.S3_SECRET_KEY
    )
  ) {
    console.error(
      "Muhit o'zgaruvchilari noto'g'ri:\n  S3_*: STORAGE_DRIVER=s3 uchun hammasi kerak",
    );
    process.exit(1);
  }
  // `TRUST_PROXY=true` — hamma proxy'ga ishonch: `req.ip` = `X-Forwarded-For`ning eng chap
  // (mijoz yozgan) qiymati. Production'da kirish limiti, davomat zonasi (IP) va do'kon limitlarini
  // aldash mumkin bo'lardi, shuning uchun hop soni yoki proxy manzili talab qilinadi.
  if (data.NODE_ENV === 'production' && data.TRUST_PROXY === true) {
    console.error(
      "Muhit o'zgaruvchilari noto'g'ri:\n  TRUST_PROXY: production'da `true` emas — proxy soni (masalan `1`) yoki manzili (`loopback`, `10.0.0.1`)",
    );
    process.exit(1);
  }
  // VAPID: uchalasi birga yoki hech biri (3.17.1). Qisman berilgan bo'lsa push jimgina buzilardi.
  const vapidSet = [data.VAPID_PUBLIC_KEY, data.VAPID_PRIVATE_KEY, data.VAPID_SUBJECT].filter(
    Boolean,
  ).length;
  if (vapidSet !== 0 && vapidSet !== 3) {
    console.error(
      "Muhit o'zgaruvchilari noto'g'ri:\n  VAPID_*: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY va VAPID_SUBJECT birga berilishi kerak (yoki uchalasi ham yo'q)",
    );
    process.exit(1);
  }
  // --- 8-modul --- (S.7): do'kon kaliti xodim kalitidan boshqa bo'lishi shart.
  if (data.JWT_SHOP_SECRET && data.JWT_SHOP_SECRET === data.JWT_ACCESS_SECRET) {
    console.error(
      "Muhit o'zgaruvchilari noto'g'ri:\n  JWT_SHOP_SECRET: JWT_ACCESS_SECRET bilan bir xil bo'lmasin",
    );
    process.exit(1);
  }
  return data;
}

export const env: Env = loadEnv();
/** Web Push yoqilganmi (VAPID kalitlari to'liq berilgan). */
export const webPushEnabled = Boolean(env.VAPID_PUBLIC_KEY);
export const isTest = env.NODE_ENV === 'test';
export const isProd = env.NODE_ENV === 'production';
/** 2.10.5: standart — development va test'da yoqiq, production'da o'chiq. */
export const testChannelEnabled = env.TEST_CHANNEL_ENABLED ?? !isProd;

// --- 6-modul ---
/** S.7: `INTEGRATIONS_MODE` (berilmasa: production'da `live`, boshqa muhitlarda `sandbox`). */
export function integrationsMode(): 'live' | 'sandbox' | 'off' {
  return env.INTEGRATIONS_MODE ?? (isProd ? 'live' : 'sandbox');
}
