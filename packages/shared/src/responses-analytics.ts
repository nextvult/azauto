import { z } from 'zod';
import { ANALYTICS_PRESETS, DATA_JOB_KINDS } from './analytics.js';
import { ROLES, SEGMENTS } from './roles.js';
import { ORDER_STATUSES } from './sales.js';

/**
 * 7-modul server JAVOB sxemalari (tz/09; F.3.2, F.4.6). Frontend javobni shular bilan parse
 * qiladi; backend testlari ham javobni shular bilan tekshiradi. Sana — ISO satr, pul — Decimal satr.
 */

const dateTime = z.string();
const ymd = z.string();
const money = z.string();
const pct = z.number().nullable();

// ---------- Analitika (7.3.2) ----------

export const ADVICE_CODES = [
  'SOURCE_COMPARE',
  'FOLLOW_UP_HEAVY',
  'UNSORTED_WAITING',
  'LOST_TOP_REASON',
  'SLOW_FIRST_RESPONSE',
] as const;
export type AdviceCode = (typeof ADVICE_CODES)[number];

export const adviceItemSchema = z.object({
  code: z.string(),
  severity: z.enum(['INFO', 'WARN']),
  params: z.record(z.string(), z.unknown()),
});
export type AdviceItem = z.infer<typeof adviceItemSchema>;

export const funnelItemSchema = z.object({
  key: z.string(),
  kind: z.enum(['UNSORTED', 'STAGE', 'WON', 'LOST']),
  stageId: z.string().nullable(),
  count: z.number().int(),
  sharePct: pct,
  nameUz: z.string().nullable().optional(),
  nameRu: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  role: z.string().nullable().optional(),
  isDeleted: z.boolean().optional(),
});
export type FunnelItem = z.infer<typeof funnelItemSchema>;

/** Manba qatori: guruh (`isGroup`, nomi `nameUz`/`nameRu`) yoki guruhga tushmagan xom kalit (`name`). */
export const sourceItemSchema = z.object({
  key: z.string(),
  isGroup: z.boolean(),
  name: z.string().nullable(),
  nameUz: z.string().nullable(),
  nameRu: z.string().nullable(),
  deals: z.number().int(),
  won: z.number().int(),
  conversionPct: pct,
  salesUzs: money,
});
export type SourceItem = z.infer<typeof sourceItemSchema>;

/** `NO_OWNER` — «Mas'ulsiz», `NO_SELLER` — «Do'kon» (sotuvchisiz); ikkalasida `userId: null`. */
export const employeeItemSchema = z.object({
  kind: z.enum(['USER', 'NO_OWNER', 'NO_SELLER']),
  userId: z.string().nullable(),
  name: z.string().nullable(),
  deals: z.number().int(),
  won: z.number().int(),
  conversionPct: pct,
  firstResponse: z
    .object({
      medianSec: z.number(),
      cases: z.number().int(),
      grade: z.enum(['GOOD', 'NORMAL', 'BAD']),
    })
    .nullable(),
  orders: z.number().int(),
  salesUzs: money,
});
export type EmployeeItem = z.infer<typeof employeeItemSchema>;

export const analyticsResponse = z.object({
  period: z.object({
    from: ymd,
    to: ymd,
    preset: z.enum(ANALYTICS_PRESETS).nullable(),
    timezone: z.string(),
  }),
  asOf: dateTime.nullable(),
  kpi: z.object({
    deals: z.number().int(),
    won: z.number().int(),
    conversionPct: pct,
    spam: z.number().int(),
    salesUzs: money,
    orders: z.number().int(),
    avgCheckUzs: money.nullable(),
  }),
  advice: z.array(adviceItemSchema),
  funnel: z.array(funnelItemSchema),
  sources: z.array(sourceItemSchema),
  employees: z.array(employeeItemSchema),
  payments: z.object({
    items: z.array(
      z.object({ methodCode: z.string(), firmName: z.string().nullable(), amountUzs: money }),
    ),
    shortfallUzs: money,
    shortfallKind: z.enum(['DISCOUNT', 'DEBT']),
    usdRate: z.string(),
  }),
  lostReasons: z.array(z.object({ code: z.string(), count: z.number().int(), sharePct: pct })),
});
export type AnalyticsResponse = z.infer<typeof analyticsResponse>;

export const queuedResponse = z.object({ queued: z.literal(true) });

// ---------- Tizim holati (7.7.8) ----------

export const CHECK_STATUSES = ['OK', 'WARN', 'CRIT', 'OFF'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export const statusItemSchema = z.object({
  key: z.string(),
  subject: z.string(),
  group: z.string(),
  status: z.enum(CHECK_STATUSES),
  code: z.string(),
  params: z.record(z.string(), z.unknown()).nullable(),
  since: dateTime,
  checkedAt: dateTime,
  ignorable: z.boolean(),
  ignored: z.boolean(),
});
export type StatusItem = z.infer<typeof statusItemSchema>;

const overall = z.enum(['OK', 'WARN', 'CRIT']);

export const systemStatusResponse = z.object({
  checkedAt: dateTime.nullable(),
  stale: z.boolean(),
  overall,
  counts: z.object({ crit: z.number().int(), warn: z.number().int(), ok: z.number().int() }),
  items: z.array(statusItemSchema),
});
export type SystemStatusResponse = z.infer<typeof systemStatusResponse>;

export const systemSummaryResponse = z.object({
  overall,
  crit: z.number().int(),
  warn: z.number().int(),
  stale: z.boolean(),
  top: z.array(statusItemSchema),
});
export type SystemSummaryResponse = z.infer<typeof systemSummaryResponse>;

export const monitorIgnoreResponse = z.object({ ignored: z.array(z.string()) });

export const systemCleanupResponse = z.object({
  items: z.array(
    z.object({
      key: z.string(),
      module: z.number().int(),
      everyHours: z.number(),
      description: z.string(),
      lastRunAt: dateTime.nullable(),
      deleted: z.number().int().nullable(),
      error: z.string().nullable(),
    }),
  ),
});
export type SystemCleanupResponse = z.infer<typeof systemCleanupResponse>;

// ---------- Ish stoli (7.5) ----------

/** Blok xato bersa o'rnida `{ error: { code } }` (7.5.1, `Promise.allSettled`). */
export const blockErrorSchema = z.object({ error: z.object({ code: z.string() }) });
const block = <T extends z.ZodType>(s: T) => z.union([blockErrorSchema, s]);

export const DASHBOARD_LINKS = [
  'CONVERSATION_ANALYSIS',
  'RECEIPT_SEARCH',
  'SYSTEM_STATUS',
] as const;
export type DashboardLink = (typeof DASHBOARD_LINKS)[number];

export const dashboardTasksBlock = z.object({
  overdue: z.number().int(),
  today: z.number().int(),
  upcoming: z.number().int(),
});
export const dashboardDealsBlock = z.object({
  byStage: z.array(z.object({ stageId: z.string(), count: z.number().int() })),
  needsReplyCount: z.number().int(),
  unsortedCount: z.number().int(),
  newToday: z.number().int(),
  wonToday: z.number().int(),
});
export const dashboardOrdersBlock = z.object({ count: z.number().int(), sumUzs: money });

export const dashboardResponse = z.object({
  /** `ADMIN` — segmentdagi hamma; `OWN` — faqat o'ziniki (7.5.2). */
  view: z.enum(['ADMIN', 'OWN']),
  date: ymd,
  tasks: block(dashboardTasksBlock),
  deals: block(dashboardDealsBlock),
  orders: block(dashboardOrdersBlock),
  system: block(systemSummaryResponse).optional(),
  links: block(z.array(z.string())).optional(),
});
export type DashboardResponse = z.infer<typeof dashboardResponse>;
export type DashboardBlockError = z.infer<typeof blockErrorSchema>;

export const ATTENDANCE_STATES = ['DAY_OFF', 'AT_WORK', 'LEFT', 'NOT_ARRIVED'] as const;

export const dashboardTeamResponse = z.object({
  date: ymd,
  items: z.array(
    z.object({
      userId: z.string(),
      name: z.string(),
      role: z.enum(ROLES),
      attendance: z
        .object({
          state: z.enum(ATTENDANCE_STATES),
          firstAt: dateTime.optional(),
          leftAt: dateTime.optional(),
          lateMinutes: z.number().optional(),
        })
        .nullable(),
      replies: z.number().int(),
      calls: z.number().int(),
      openDeals: z.number().int(),
      overdueTasks: z.number().int(),
      salesCount: z.number().int(),
      salesSumUzs: money,
    }),
  ),
});
export type DashboardTeamResponse = z.infer<typeof dashboardTeamResponse>;
export type DashboardTeamRow = DashboardTeamResponse['items'][number];

// ---------- Global qidiruv (7.6) ----------

export const searchResponse = z.object({
  tooShort: z.boolean(),
  clients: z.array(
    z.object({
      id: z.string(),
      number: z.number().int(),
      name: z.string(),
      avatarUrl: z.string().nullable(),
      primaryPhone: z.string().nullable(),
      ownerName: z.string().nullable(),
      matchedBy: z.enum(['NUMBER', 'PHONE', 'TEXT']),
    }),
  ),
  orders: z.array(
    z.object({
      id: z.string(),
      number: z.number().int(),
      clientId: z.string(),
      clientName: z.string(),
      totalUzs: money,
      status: z.enum(ORDER_STATUSES),
      createdAt: dateTime,
    }),
  ),
});
export type SearchResponse = z.infer<typeof searchResponse>;

// ---------- Zaxira (7.8.7, 7.8.8) ----------

export const BACKUP_KINDS = ['SCHEDULED', 'MANUAL', 'PRE_RESTORE', 'PRE_DEPLOY', 'VERIFY'] as const;
export const BACKUP_STATUSES = ['RUNNING', 'OK', 'FAILED'] as const;
export const REMOTE_STATUSES = ['NOT_CONFIGURED', 'PENDING', 'OK', 'FAILED'] as const;

export const backupStatusResponse = z.object({
  enabled: z.boolean(),
  intervalMinutes: z.number().int(),
  running: z.boolean(),
  lastOk: z
    .object({
      id: z.string(),
      finishedAt: dateTime.nullable(),
      dbBytes: z.number().nullable(),
      remoteStatus: z.enum(REMOTE_STATUSES),
    })
    .nullable(),
  lastRun: z
    .object({
      id: z.string(),
      status: z.enum(BACKUP_STATUSES),
      error: z.string().nullable(),
      finishedAt: dateTime.nullable(),
    })
    .nullable(),
  remote: z.object({ configured: z.boolean(), encrypted: z.boolean() }),
  localCount: z.number().int(),
  preRestore: z.array(z.string()),
  warnings: z.array(z.string()),
});
export type BackupStatusResponse = z.infer<typeof backupStatusResponse>;

export const backupRunSchema = z.object({
  id: z.string(),
  kind: z.enum(BACKUP_KINDS),
  status: z.enum(BACKUP_STATUSES),
  startedAt: dateTime,
  finishedAt: dateTime.nullable(),
  requestedById: z.string().nullable(),
  fileName: z.string().nullable(),
  dbBytes: z.number().nullable(),
  sha256: z.string().nullable(),
  encrypted: z.boolean(),
  remoteStatus: z.enum(REMOTE_STATUSES),
  remoteKey: z.string().nullable(),
  filesUploaded: z.number().int(),
  filesSkipped: z.number().int(),
  filesErrors: z.number().int(),
  error: z.string().nullable(),
});
export type BackupRun = z.infer<typeof backupRunSchema>;
export const backupRunsResponse = z.object({
  items: z.array(backupRunSchema),
  nextCursor: z.string().nullable(),
});
export const backupRunStartedResponse = z.object({ runId: z.string() });
export const backupDownloadLinkResponse = z.object({ url: z.string(), expiresAt: dateTime });

// ---------- Import va eksport (7.9.8) ----------

export const DATA_JOB_STATUSES = [
  'QUEUED',
  'RUNNING',
  'AWAITING_CONFIRM',
  'DONE',
  'FAILED',
  'CANCELLED',
] as const;
export type DataJobStatus = (typeof DATA_JOB_STATUSES)[number];

export const dataEntitiesResponse = z.object({
  items: z.array(
    z.object({
      entity: z.string(),
      canImport: z.boolean(),
      canExport: z.boolean(),
      columns: z.array(
        z.object({
          key: z.string(),
          aliases: z.array(z.string()),
          required: z.boolean(),
          description: z.string(),
          sample: z.string().optional(),
        }),
      ),
    }),
  ),
});
export type DataEntitiesResponse = z.infer<typeof dataEntitiesResponse>;
export type DataEntity = DataEntitiesResponse['items'][number];

export const dataJobSchema = z.object({
  id: z.string(),
  kind: z.enum(DATA_JOB_KINDS),
  entity: z.string(),
  segment: z.enum(SEGMENTS),
  phase: z.enum(['VALIDATE', 'APPLY', 'EXPORT']),
  status: z.enum(DATA_JOB_STATUSES),
  options: z.unknown(),
  totalRows: z.number().int().nullable(),
  processed: z.number().int(),
  created: z.number().int(),
  updated: z.number().int(),
  skipped: z.number().int(),
  failed: z.number().int(),
  warnings: z.record(z.string(), z.unknown()).nullable(),
  error: z.string().nullable(),
  cancelRequested: z.boolean(),
  requestedById: z.string(),
  createdAt: dateTime,
  startedAt: dateTime.nullable(),
  finishedAt: dateTime.nullable(),
  expiresAt: dateTime.nullable(),
  hasResult: z.boolean(),
  hasErrors: z.boolean(),
});
export type DataJob = z.infer<typeof dataJobSchema>;
export const dataJobsResponse = z.object({
  items: z.array(dataJobSchema),
  nextCursor: z.string().nullable(),
});
export const jobIdResponse = z.object({ jobId: z.string() });

// ---------- Chop etish (7.10) ----------

export const printTypesResponse = z.object({ items: z.array(z.object({ type: z.string() })) });
export const printJobSchema = z.object({
  id: z.string(),
  type: z.string(),
  params: z.unknown(),
  locale: z.enum(['uz', 'ru']),
  status: z.enum(['PENDING', 'RUNNING', 'DONE', 'FAILED']),
  error: z.string().nullable(),
  requestedById: z.string(),
  createdAt: dateTime,
  finishedAt: dateTime.nullable(),
  expiresAt: dateTime.nullable(),
});
export type PrintJob = z.infer<typeof printJobSchema>;
