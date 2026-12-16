import { z } from 'zod';
import type { Role } from './roles.js';
import type { SettingDefinition } from './settings.js';

export * from './attendance/computeDay.js';

/**
 * 5-modul (Xodimlar: jadval, davomat, oylik) umumiy turlari, so'rov sxemalari va sozlamalari.
 * tz/07-modul-5-xodimlar.md, shartnoma S.3.6. Pul API'da satr, hisob serverda `Decimal` bilan.
 */

/** 5.2.3: davomat kuzatiladigan rollar (bitta joyda). `ADMIN` kuzatilmaydi. */
export const ATTENDANCE_TRACKED_ROLES = [
  'OPERATOR',
  'WHOLESALE_MANAGER',
  'MASTER',
  'COURIER',
] as const satisfies readonly Role[];
export function isTrackedRole(role: Role): boolean {
  return (ATTENDANCE_TRACKED_ROLES as readonly Role[]).includes(role);
}
/** 5.12.1: sotuv, foyda, kam ishlash va jarimalar qismi bor rollar. */
export const PAYROLL_SALES_ROLES = [
  'OPERATOR',
  'WHOLESALE_MANAGER',
] as const satisfies readonly Role[];
/** 5.12.1: usta va kuryer ishlari qismi bor rollar. */
export const PAYROLL_WORKS_ROLES = ['MASTER', 'COURIER'] as const satisfies readonly Role[];

export const ATTENDANCE_KINDS = ['IN', 'OUT'] as const;
export type AttendanceKind = (typeof ATTENDANCE_KINDS)[number];
export const ATTENDANCE_METHODS = [
  'AUTO_NETWORK',
  'AUTO_LEARNED',
  'AUTO_GPS',
  'AUTO_ANY',
  'AUTO_CLOSE',
  'MANUAL_NETWORK',
  'MANUAL_GPS',
  'BOT_GPS',
  'ADMIN',
] as const;
export type AttendanceMethod = (typeof ATTENDANCE_METHODS)[number];
export const ACTIVITY_KINDS = ['REQUEST', 'GPS', 'MESSAGE', 'CALL', 'EXTERNAL'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export const ZONE_REASONS = [
  'CONFIGURED_NETWORK',
  'LEARNED_NETWORK',
  'GPS',
  'NO_ZONE',
  'EXTERNAL',
] as const;
export type ZoneReason = (typeof ZONE_REASONS)[number];
export const DAY_OFF_SOURCES = ['SELF', 'BOT', 'ADMIN'] as const;
export type DayOffSource = (typeof DAY_OFF_SOURCES)[number];
export const TODAY_STATES = ['DAY_OFF', 'AT_WORK', 'LEFT', 'NOT_ARRIVED'] as const;
export type TodayState = (typeof TODAY_STATES)[number];
export const PAYROLL_DETAIL_COMPONENTS = ['SALES', 'RESPONSE', 'TASK', 'FINES', 'WORKS'] as const;
export type PayrollDetailComponent = (typeof PAYROLL_DETAIL_COMPONENTS)[number];

// --- Umumiy maydonlar ---
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'TIME_FORMAT' });
export const monthField = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { error: 'MONTH_FORMAT' });
export const dateField = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, { error: 'DATE_FORMAT' })
  .refine(
    (v) =>
      !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
      new Date(`${v}T00:00:00Z`).toISOString().startsWith(v),
    {
      error: 'DATE_FORMAT',
    },
  );
const uuid = z.uuid();
const version = z.number().int().min(0);
const booleanString = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true');
/** Dollar summasi: > 0, 2 xonagacha (5.13.1). */
const positiveUsd = z
  .union([z.number(), z.string().trim()])
  .transform((v) => String(v))
  .pipe(z.string().regex(/^\d{1,10}(\.\d+)?$/, { error: 'MONEY_FORMAT' }))
  .refine((v) => Number(v) > 0, { error: 'MUST_BE_POSITIVE' });
/** Dollar summasi: ≥ 0 (5.13.2). */
const nonNegativeUsd = z
  .union([z.number().min(0), z.string().trim()])
  .transform((v) => String(v))
  .pipe(z.string().regex(/^\d{1,10}(\.\d+)?$/, { error: 'MONEY_FORMAT' }));
const uzsAmount = z
  .union([z.number().min(0), z.string().trim()])
  .transform((v) => String(v))
  .pipe(z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, { error: 'MONEY_FORMAT' }));
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

// --- Jadval (5.3, 5.18) ---
export const schedulePutBody = z
  .object({
    startTime: hhmm,
    endTime: hhmm,
    dailyNormMinutes: z.number().int().min(1).max(1440).nullable().default(null),
    salaryUzs: uzsAmount.default('0'),
    weeklyDaysOff: z
      .array(z.number().int().min(1).max(7))
      .max(7)
      .refine((v) => new Set(v).size === v.length, { error: 'DUPLICATE' })
      .default([]),
    validFrom: dateField.optional(),
    version,
  })
  .strict();
export type SchedulePutBody = z.output<typeof schedulePutBody>;

export const userIdParams = z.object({ userId: uuid });
export const daysOffQuery = z.object({
  userId: uuid.optional(),
  from: dateField.optional(),
  to: dateField.optional(),
});
export const dayOffBody = z.object({ userId: uuid.optional(), date: dateField }).strict();

// --- Davomat (5.6, 5.8, 5.10) ---
export const checkBody = z
  .object({
    lat: lat.optional(),
    lng: lng.optional(),
    accuracyM: z.number().min(0).max(100_000).optional(),
  })
  .strict()
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    error: 'LAT_LNG_TOGETHER',
    path: ['lng'],
  });
export const pingBody = z
  .object({ lat, lng, accuracyM: z.number().min(0).max(100_000).optional() })
  .strict();
export const adminMarkBody = z
  .object({
    userId: uuid,
    at: z.iso.datetime({ offset: true }),
    kind: z.enum(ATTENDANCE_KINDS),
    comment: z.string().trim().max(200).optional(),
  })
  .strict();
export const attendanceDaysQuery = z.object({ userId: uuid.optional(), month: monthField });
export const attendanceMarksQuery = z.object({ userId: uuid.optional(), date: dateField });
export const attendanceSummaryQuery = z.object({ month: monthField });
export const attendanceTodayQuery = z.object({ date: dateField.optional() });
export const zoneNetworkBody = z.object({ label: z.string().trim().max(60).optional() }).strict();
export const zoneNetworkParams = z.object({ ip: z.string().min(2).max(64) });
export const zoneLocationBody = z
  .object({ name: z.string().trim().min(1).max(60), lat, lng })
  .strict();
export const zoneLocationParams = z.object({ id: z.string().min(1).max(64) });

// --- Oylik (5.12–5.14) ---
export const payrollListQuery = z.object({ month: monthField });
export const payrollCardQuery = z.object({
  month: monthField,
  live: booleanString.optional(),
});
export const payrollDetailsQuery = z.object({
  month: monthField,
  component: z.enum(PAYROLL_DETAIL_COMPONENTS),
  cursor: z
    .string()
    .regex(/^\d{1,6}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  live: booleanString.optional(),
});
export const fineBody = z
  .object({
    month: monthField,
    amountUsd: positiveUsd,
    reason: z.string().trim().max(200).optional(),
  })
  .strict();
export const adjustmentBody = z
  .object({ month: monthField, profitUsd: nonNegativeUsd, version: version.optional() })
  .strict();
export const closeBody = z.object({ month: monthField }).strict();
export const closuresQuery = z.object({ all: booleanString.optional() });
export const closureDeleteBody = z
  .object({ reason: z.string().trim().max(200).optional() })
  .strict();

// --- Sozlamalar (5.21) ---
function def<S extends z.ZodType>(d: SettingDefinition<S>): SettingDefinition<S> {
  return d;
}
const usdSetting = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, { error: 'MONEY_FORMAT' });
const minutes720 = z.number().int().min(0).max(720);
const ipAddress = z.union([z.ipv4(), z.ipv6()]);
const percentValue = z
  .union([z.number(), z.string().trim()])
  .transform((v) => String(v))
  .pipe(z.string().regex(/^\d{1,3}(\.\d)?$/, { error: 'PERCENT_FORMAT' }))
  .refine((v) => Number(v) <= 100, { error: 'PERCENT_RANGE' });

export const staffSettings = {
  'staff.defaultSchedule': def({
    scope: 'GLOBAL',
    public: false,
    section: 'staff',
    schema: z
      .object({ start: hhmm, end: hhmm, lunchMinutes: z.number().int().min(0).max(240) })
      .strict()
      .refine((v) => v.start < v.end, { error: 'START_BEFORE_END', path: ['end'] }),
    default: { start: '09:00', end: '19:00', lunchMinutes: 60 },
  }),
  'staff.dayOffHorizonDays': def({
    scope: 'GLOBAL',
    public: true,
    section: 'staff',
    schema: z.number().int().min(1).max(60),
    default: 14,
  }),
  'staff.hiddenUserIds': def({
    scope: 'GLOBAL',
    public: false,
    section: 'staff',
    schema: z.array(uuid).refine((v) => new Set(v).size === v.length, { error: 'DUPLICATE' }),
    default: [] as string[],
  }),
  'attendance.officeNetworks': def({
    scope: 'GLOBAL',
    public: false,
    section: 'attendance',
    schema: z.array(
      z
        .object({
          ip: ipAddress,
          label: z.string().trim().max(60).nullish(),
          addedAt: z.iso.datetime({ offset: true }),
          addedById: uuid.nullable(),
        })
        .strict(),
    ),
    default: [] as Array<{
      ip: string;
      label?: string | null | undefined;
      addedAt: string;
      addedById: string | null;
    }>,
  }),
  'attendance.officeLocations': def({
    scope: 'GLOBAL',
    public: false,
    section: 'attendance',
    schema: z.array(
      z
        .object({ id: z.string().min(1).max(64), name: z.string().trim().min(1).max(60), lat, lng })
        .strict(),
    ),
    default: [] as Array<{ id: string; name: string; lat: number; lng: number }>,
  }),
  'attendance.radiusMeters': def({
    scope: 'GLOBAL',
    public: false,
    section: 'attendance',
    schema: z.number().int().min(50).max(2000),
    default: 200,
  }),
  'attendance.gpsAccuracyCapMeters': def({
    scope: 'GLOBAL',
    public: false,
    section: 'attendance',
    schema: z.number().int().min(0).max(1000),
    default: 150,
  }),
  'attendance.learning': def({
    scope: 'GLOBAL',
    public: false,
    section: 'attendance',
    schema: z
      .object({
        enabled: z.boolean(),
        minComputers: z.number().int().min(2).max(20),
        from: hhmm,
        to: hhmm,
      })
      .strict()
      .refine((v) => v.from < v.to, { error: 'START_BEFORE_END', path: ['to'] }),
    default: { enabled: true, minComputers: 2, from: '07:00', to: '20:00' },
  }),
  'attendance.ping': def({
    scope: 'GLOBAL',
    public: true,
    section: 'attendance',
    schema: z
      .object({
        firstDelaySeconds: z.number().int().min(1).max(600),
        intervalMinutes: z.number().int().min(1).max(60),
      })
      .strict(),
    default: { firstDelaySeconds: 8, intervalMinutes: 10 },
  }),
  'attendance.maxGapMinutes': def({
    scope: 'GLOBAL',
    public: true,
    section: 'attendance',
    schema: z.number().int().min(1).max(240),
    default: 40,
  }),
  'attendance.lateGraceMinutes': def({
    scope: 'GLOBAL',
    public: true,
    section: 'attendance',
    schema: z.number().int().min(0).max(120),
    default: 10,
  }),
  'attendance.undertimeGraceMinutes': def({
    scope: 'GLOBAL',
    public: true,
    section: 'attendance',
    schema: z.number().int().min(0).max(120),
    default: 10,
  }),
  'attendance.reminders': def({
    scope: 'GLOBAL',
    public: false,
    section: 'attendance',
    schema: z
      .object({
        staffNotStarted: z.object({ afterMinutes: minutes720, windowMinutes: minutes720 }).strict(),
        fieldNotCheckedIn: z
          .object({
            selfAfterMinutes: minutes720,
            adminsAfterMinutes: minutes720,
            adminsWindowMinutes: minutes720,
          })
          .strict(),
        adminDigestTime: hhmm,
      })
      .strict(),
    default: {
      staffNotStarted: { afterMinutes: 5, windowMinutes: 120 },
      fieldNotCheckedIn: { selfAfterMinutes: 15, adminsAfterMinutes: 60, adminsWindowMinutes: 240 },
      adminDigestTime: '10:30',
    },
  }),
  'payroll.calcStartDate': def({
    scope: 'GLOBAL',
    public: false,
    section: 'payroll',
    schema: dateField.nullable(),
    default: null as string | null,
  }),
  'payroll.profitSharePercent': def({
    scope: 'GLOBAL',
    public: false,
    section: 'payroll',
    schema: percentValue,
    default: '10',
  }),
  'payroll.brandRates': def({
    scope: 'GLOBAL',
    public: false,
    section: 'payroll',
    schema: z
      .array(z.object({ brandId: uuid, percent: percentValue }).strict())
      .refine((v) => new Set(v.map((r) => r.brandId)).size === v.length, { error: 'DUPLICATE' }),
    default: [] as Array<{ brandId: string; percent: string }>,
  }),
  'payroll.responsePenalty': def({
    scope: 'GLOBAL',
    public: false,
    section: 'payroll',
    schema: z
      .object({
        amountUsd: usdSetting,
        thresholdMinutes: z.number().int().min(0).max(1440),
        cutoffBeforeEndMinutes: z.number().int().min(0).max(1440),
      })
      .strict(),
    default: { amountUsd: '0.50', thresholdMinutes: 15, cutoffBeforeEndMinutes: 15 },
  }),
  'payroll.taskPenalty': def({
    scope: 'GLOBAL',
    public: false,
    section: 'payroll',
    schema: z.object({ perDayUsd: usdSetting, maxPerTaskUsd: usdSetting }).strict(),
    default: { perDayUsd: '0.25', maxPerTaskUsd: '1.00' },
  }),
};
