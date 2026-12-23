import { z } from 'zod';
import { DAY_FLAGS } from './attendance/computeDay.js';
import { DEVICE_TYPES, ROLES } from './roles.js';
import {
  ATTENDANCE_KINDS,
  ATTENDANCE_METHODS,
  DAY_OFF_SOURCES,
  PAYROLL_DETAIL_COMPONENTS,
  TODAY_STATES,
} from './staff.js';

/**
 * 5-modul (Xodimlar: jadval, davomat, oylik) server JAVOB sxemalari (F.3.2, F.4.6).
 * Manba: apps/api/src/modules/staff/{schedule,attendance,payroll}.service.ts, tz/07 5.18.
 * Frontend javobni shu sxemalar bilan parse qiladi; backend testlari ham shular bilan tekshiradi.
 * Pul — satr (`"495.87"`), sana — `YYYY-MM-DD`, vaqt — ISO satr.
 */

const dateTime = z.string();
const uuid = z.uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const month = z.string().regex(/^\d{4}-\d{2}$/);
const money = z.string();
const role = z.enum(ROLES);

// ---------- Jadval (5.3, 5.18) ----------

/** Jadval ko'rinishi. `salaryUzs` — faqat admin va xodimning o'ziga (5.16: kalit umuman yo'q). */
export const scheduleViewSchema = z.object({
  validFrom: day.nullable(),
  active: z.boolean(),
  startTime: z.string(),
  endTime: z.string(),
  dailyNormMinutes: z.number().int().nullable(),
  effectiveNormMinutes: z.number().int(),
  weeklyDaysOff: z.array(z.number().int()),
  salaryUzs: money.optional(),
  version: z.number().int(),
});
export type ScheduleView = z.infer<typeof scheduleViewSchema>;

/** `GET /schedules`. */
export const schedulesResponse = z.object({
  items: z.array(
    z.object({
      userId: uuid,
      name: z.string(),
      role,
      schedule: scheduleViewSchema,
      today: z.object({
        employed: z.boolean(),
        isDayOff: z.boolean(),
        dayOffSource: z.enum(['WEEKLY', ...DAY_OFF_SOURCES]).nullable(),
        onShiftNow: z.boolean(),
      }),
      upcomingDaysOff: z.array(day),
    }),
  ),
});
export type SchedulesResponse = z.infer<typeof schedulesResponse>;
export type ScheduleListItem = SchedulesResponse['items'][number];

/** `GET /schedules/:userId`, `PUT /schedules/:userId`. `versions` — faqat `schedule.manage`. */
export const scheduleDetailResponse = z.object({
  userId: uuid,
  name: z.string(),
  role,
  current: scheduleViewSchema,
  versions: z.array(scheduleViewSchema.extend({ id: uuid, createdAt: dateTime })).optional(),
});
export type ScheduleDetailResponse = z.infer<typeof scheduleDetailResponse>;

/** `GET /days-off` — haftalik (`WEEKLY`, `id: null`) va sanalar birga. */
export const daysOffResponse = z.object({
  items: z.array(
    z.object({
      userId: uuid,
      date: day,
      source: z.enum(['WEEKLY', ...DAY_OFF_SOURCES]),
      id: uuid.nullable(),
    }),
  ),
});
export type DaysOffResponse = z.infer<typeof daysOffResponse>;
export type DayOffItem = DaysOffResponse['items'][number];

/** `POST /days-off` (201 / 200). */
export const dayOffResponse = z.object({
  id: uuid,
  userId: uuid,
  date: day,
  source: z.enum(DAY_OFF_SOURCES),
  createdById: uuid.nullable(),
  createdAt: dateTime,
});
export type DayOffResponse = z.infer<typeof dayOffResponse>;

// ---------- Davomat (5.8, 5.10) ----------

/** `GET /attendance/me` — tepa panel tugmasi (5.8.4). */
export const attendanceMeResponse = z.object({
  tracked: z.boolean(),
  zoneConfigured: z.boolean(),
  open: z.boolean(),
  since: dateTime.optional(),
  leftToday: z.boolean(),
  lastOutAt: dateTime.optional(),
});
export type AttendanceMeResponse = z.infer<typeof attendanceMeResponse>;

/** Davomat belgisi (5.8). `check-in`, `check-out`, `POST /attendance/marks` javobi. */
export const attendanceMarkSchema = z.object({
  id: uuid,
  userId: uuid,
  date: day,
  at: dateTime,
  kind: z.enum(ATTENDANCE_KINDS),
  method: z.enum(ATTENDANCE_METHODS),
  deviceType: z.enum(DEVICE_TYPES).nullable(),
  ip: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  accuracyM: z.number().nullable(),
  distanceM: z.number().nullable(),
  locationId: z.string().nullable(),
  locationName: z.string().nullable(),
  comment: z.string().nullable(),
  createdById: uuid.nullable(),
  createdAt: dateTime,
  deletedAt: dateTime.nullable(),
  deletedById: uuid.nullable(),
});
export type AttendanceMark = z.infer<typeof attendanceMarkSchema>;

/** `GET /attendance/marks?userId=&date=` (5.10.2). */
export const attendanceMarksResponse = z.object({
  items: z.array(
    attendanceMarkSchema.extend({
      createdByName: z.string().nullable(),
      deletedByName: z.string().nullable(),
    }),
  ),
});
export type AttendanceMarksResponse = z.infer<typeof attendanceMarksResponse>;

/** «Bugun» katakchasi (5.10.3). */
export const todayCellSchema = z.object({
  state: z.enum(TODAY_STATES),
  firstAt: dateTime.optional(),
  leftAt: dateTime.optional(),
  lateMinutes: z.number().int().optional(),
});
export type TodayCell = z.infer<typeof todayCellSchema>;

/** `GET /attendance/today`. */
export const attendanceTodayResponse = z.object({
  date: day,
  items: z.array(todayCellSchema.extend({ userId: uuid, name: z.string(), role })),
});
export type AttendanceTodayResponse = z.infer<typeof attendanceTodayResponse>;

const attendanceTotals = {
  workedDays: z.number().int(),
  workedMinutes: z.number().int(),
  lateMinutes: z.number().int(),
  lateDays: z.number().int(),
  undertimeMinutes: z.number().int(),
  absentDays: z.number().int(),
  notEmployedDays: z.number().int(),
};

/** `GET /attendance/summary?month=` (5.10.4). */
export const attendanceSummaryResponse = z.object({
  month,
  items: z.array(
    z.object({
      userId: uuid,
      name: z.string(),
      role,
      today: todayCellSchema,
      ...attendanceTotals,
    }),
  ),
});
export type AttendanceSummaryResponse = z.infer<typeof attendanceSummaryResponse>;
export type AttendanceSummaryItem = AttendanceSummaryResponse['items'][number];

/** `GET /attendance/days?userId=&month=` (5.10.1). Kunlar yangisi tepada. */
export const attendanceDaysResponse = z.object({
  userId: uuid,
  month,
  schedule: z.object({
    start: z.string(),
    end: z.string(),
    dailyNormMinutes: z.number().int(),
  }),
  totals: z.object(attendanceTotals),
  days: z.array(
    z.object({
      date: day,
      weekday: z.number().int().min(1).max(7),
      firstAt: dateTime.nullable(),
      lastAt: dateTime.nullable(),
      open: z.boolean(),
      workedMinutes: z.number().int(),
      lateMinutes: z.number().int(),
      undertimeMinutes: z.number().int(),
      flags: z.array(z.enum(DAY_FLAGS)),
      dayOffSource: z.enum(['WEEKLY', ...DAY_OFF_SOURCES]).nullable(),
    }),
  ),
  params: z.object({
    maxGapMinutes: z.number().int(),
    lateGraceMinutes: z.number().int(),
    undertimeGraceMinutes: z.number().int(),
  }),
});
export type AttendanceDaysResponse = z.infer<typeof attendanceDaysResponse>;
export type AttendanceDay = AttendanceDaysResponse['days'][number];

/** `GET /attendance/zone` va zona amallari (5.6.5). */
export const attendanceZoneResponse = z.object({
  currentIp: z.string().nullable(),
  currentIsOffice: z.boolean(),
  networks: z.array(
    z.object({
      ip: z.string(),
      label: z.string().nullish(),
      addedAt: dateTime,
      addedById: uuid.nullable(),
    }),
  ),
  locations: z.array(
    z.object({ id: z.string(), name: z.string(), lat: z.number(), lng: z.number() }),
  ),
  radiusMeters: z.number().int(),
  learnedToday: z.array(z.object({ ip: z.string(), reason: z.string(), learnedAt: dateTime })),
});
export type AttendanceZoneResponse = z.infer<typeof attendanceZoneResponse>;

/** `POST /attendance/zone/locations` (201). */
export const zoneLocationResponse = z.object({
  id: z.string(),
  name: z.string(),
  lat: z.number(),
  lng: z.number(),
});

// ---------- Oylik (5.12–5.14) ----------

/** `GET /payroll?month=` (5.18): ro'yxat qatori. Sotuv qismlari faqat sotuv rollarida (`null`). */
export const payrollListResponse = z.object({
  month,
  items: z.array(
    z.object({
      userId: uuid,
      name: z.string(),
      role,
      state: z.enum(['LIVE', 'CLOSED']),
      closureId: uuid.nullable(),
      salaryUsd: money,
      salesShareUsd: money.nullable(),
      profitShareUsd: money.nullable(),
      undertimeUsd: money.nullable(),
      finesUsd: money,
      totalUsd: money,
      totalUzs: money,
      isNegative: z.boolean(),
    }),
  ),
});
export type PayrollListResponse = z.infer<typeof payrollListResponse>;
export type PayrollListItem = PayrollListResponse['items'][number];

/** `GET /payroll/:userId?month=&live=` (5.12.13). Sotuv qismlari faqat sotuv rollarida bor. */
export const payrollCardResponse = z.object({
  userId: uuid,
  month,
  role,
  state: z.enum(['LIVE', 'CLOSED']),
  closure: z
    .object({ id: uuid, version: z.number().int(), closedAt: dateTime, closedBy: uuid })
    .nullable(),
  rate: z.object({ value: z.string(), source: z.enum(['ONE_C', 'MANUAL', 'SETTING']) }),
  components: z.object({
    salary: z.object({ usd: money, uzs: money, configured: z.boolean() }),
    salesShare: z
      .object({ usd: money, orders: z.number().int(), available: z.boolean() })
      .optional(),
    profitShare: z.object({ usd: money, profitUsd: money, percent: z.string() }).optional(),
    undertime: z
      .object({
        usd: money,
        minutes: z.number().int(),
        monthNormMinutes: z.number().int(),
        uzsPerMinute: money,
      })
      .optional(),
    responsePenalty: z
      .object({ usd: money, cases: z.number().int(), rateUsd: money, available: z.boolean() })
      .optional(),
    taskPenalty: z
      .object({ usd: money, tasks: z.number().int(), available: z.boolean() })
      .optional(),
    manualFines: z.object({ usd: money, count: z.number().int() }),
  }),
  totalUsd: money,
  totalUzs: money,
  isNegative: z.boolean(),
  computedAt: dateTime,
});
export type PayrollCardResponse = z.infer<typeof payrollCardResponse>;

/** Tafsilot qatorlari (`component` bo'yicha). */
export const payrollSalesRowSchema = z.object({
  orderId: uuid,
  number: z.number().int(),
  createdAt: dateTime,
  totalUzs: money,
  paidUzs: money,
  paidRatio: z.string(),
  brands: z.array(
    z.object({
      brandId: z.string().nullable(),
      brandName: z.string().nullable(),
      percent: z.string(),
    }),
  ),
  shareUsd: money,
});
export const payrollResponseRowSchema = z.object({
  messageId: z.string(),
  clientId: uuid,
  clientName: z.string().nullable(),
  receivedAt: dateTime,
  firstReplyAt: dateTime.nullable(),
  replyMinutes: z.number().int().nullable(),
  noReply: z.boolean(),
});
export const payrollTaskRowSchema = z.object({
  taskId: uuid,
  clientId: uuid.nullable(),
  clientName: z.string().nullable(),
  dueAt: dateTime,
  completedAt: dateTime.nullable(),
  open: z.boolean(),
  daysLate: z.number().int(),
  amountUsd: money,
});
export const payrollFineRowSchema = z.object({
  id: uuid,
  amountUsd: money,
  amountUzs: money,
  reason: z.string().nullable(),
  createdById: uuid,
  createdAt: dateTime,
});
export type PayrollSalesRow = z.infer<typeof payrollSalesRowSchema>;
export type PayrollResponseRow = z.infer<typeof payrollResponseRowSchema>;
export type PayrollTaskRow = z.infer<typeof payrollTaskRowSchema>;
export type PayrollFineRow = z.infer<typeof payrollFineRowSchema>;

/** `GET /payroll/:userId/details?month=&component=&cursor=` — siljish kursori bilan. */
export const payrollDetailsResponse = z.object({
  component: z.enum(PAYROLL_DETAIL_COMPONENTS),
  items: z.array(z.record(z.string(), z.unknown())),
  total: z.number().int(),
  nextCursor: z.string().nullable(),
});
export type PayrollDetailsResponse = z.infer<typeof payrollDetailsResponse>;

/** Tafsilot qatori sxemasi `component` bo'yicha (`items` ni aniq turga o'tkazish uchun). */
export const PAYROLL_DETAIL_ROW_SCHEMAS = {
  SALES: payrollSalesRowSchema,
  RESPONSE: payrollResponseRowSchema,
  TASK: payrollTaskRowSchema,
  FINES: payrollFineRowSchema,
} as const;

/** `PUT /payroll/:userId/adjustment`. */
export const payrollAdjustmentResponse = z.object({
  userId: uuid,
  month,
  profitUsd: money,
  version: z.number().int(),
  updatedAt: dateTime,
});

/** `POST /payroll/:userId/fines` (201). */
export const payrollFineResponse = z.object({
  id: uuid,
  userId: uuid,
  month,
  amountUsd: money,
  reason: z.string().nullable(),
  createdById: uuid,
  createdAt: dateTime,
});

/** Yopish yozuvi (5.14.1): `POST /payroll/:userId/close`, `GET /payroll/:userId/closures`. */
export const payrollClosureSchema = z.object({
  id: uuid,
  userId: uuid,
  name: z.string().nullable().optional(),
  month,
  version: z.number().int(),
  totalUsd: money,
  totalUzs: money,
  rate: z.string(),
  rateSource: z.string(),
  closedAt: dateTime,
  closedById: uuid,
  closedByName: z.string().nullable().optional(),
  supersededAt: dateTime.nullable(),
  deletedAt: dateTime.nullable(),
  deletedById: uuid.nullable(),
  deleteReason: z.string().nullable(),
});
export type PayrollClosure = z.infer<typeof payrollClosureSchema>;

export const payrollClosuresResponse = z.object({ items: z.array(payrollClosureSchema) });
export type PayrollClosuresResponse = z.infer<typeof payrollClosuresResponse>;

/** `GET /payroll/closures/:id` — snapshot to'liq (ichki tuzilishi `PayrollCardResponse` + tafsilot). */
export const payrollClosureDetailResponse = payrollClosureSchema.extend({
  snapshot: z.looseObject({ card: payrollCardResponse.partial().loose() }),
});
export type PayrollClosureDetailResponse = z.infer<typeof payrollClosureDetailResponse>;
