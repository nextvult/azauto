import {
  adjustmentBody,
  adminMarkBody,
  attendanceDaysResponse,
  attendanceMarkSchema,
  attendanceMarksResponse,
  attendanceMeResponse,
  attendanceSummaryResponse,
  attendanceZoneResponse,
  checkBody,
  dayOffBody,
  dayOffResponse,
  daysOffResponse,
  exchangeRateBody,
  fineBody,
  PAYROLL_DETAIL_ROW_SCHEMAS,
  payrollAdjustmentResponse,
  payrollCardResponse,
  payrollClosureDetailResponse,
  payrollClosureSchema,
  payrollClosuresResponse,
  payrollDetailsResponse,
  payrollFineResponse,
  payrollListResponse,
  scheduleDetailResponse,
  schedulePutBody,
  schedulesResponse,
  settingsPatchBody,
  zoneLocationBody,
  zoneLocationResponse,
  type PayrollDetailComponent,
  type SchedulePutBody,
  type SettingsPatchBody,
} from '@azauto/shared';
import { z } from 'zod';
import { api } from '@/api/client';
import { cleanParams } from '@/api/keys';

// 5-modul API chaqiruvlari (apps/api/src/modules/staff/staff.routes.ts, tz/07 5.18). Komponentlar
// bularni faqat hook'lar orqali chaqiradi (F.5.3). Javob shared sxemalari bilan tekshiriladi (F.4.6).

const enc = encodeURIComponent;

/** `GET /dashboard/team` (7-modul, 7.5.4) — «Jamoa» kartochkalari. Shakl: dashboard.service `getTeam`. */
export const teamResponse = z.object({
  date: z.string(),
  items: z.array(
    z.object({
      userId: z.uuid(),
      name: z.string(),
      role: z.string(),
      attendance: z
        .object({
          state: z.enum(['DAY_OFF', 'AT_WORK', 'LEFT', 'NOT_ARRIVED']),
          firstAt: z.string().optional(),
          leftAt: z.string().optional(),
          lateMinutes: z.number().int().optional(),
        })
        .nullable(),
      replies: z.number().int(),
      calls: z.number().int(),
      salesCount: z.number().int(),
    }),
  ),
});
export type TeamResponse = z.infer<typeof teamResponse>;
export type TeamMember = TeamResponse['items'][number];

/** Ichki raqam uchun xodimlar ro'yxati (`users.read`), faqat kerakli maydonlar. */
const usersPage = z.object({
  items: z.array(z.object({ id: z.uuid(), extension: z.string().nullable() })),
  nextCursor: z.string().nullable(),
});

/** `GET /settings` — faqat «Oylik stavkalari» va davomat masofasi uchun kerakli qismi. */
const settingsList = z.object({
  items: z.array(z.object({ key: z.string(), value: z.unknown(), version: z.number().int() })),
});
export type SettingsItems = z.infer<typeof settingsList>['items'];

const brandsResponse = z.object({
  items: z.array(z.object({ id: z.uuid(), name: z.string(), isActive: z.boolean() })),
});
export type Brand = z.infer<typeof brandsResponse>['items'][number];

const rateResponse = z.object({
  rate: z.string(),
  source: z.string(),
  effectiveAt: z.string().nullable(),
});

export const staffApi = {
  // --- Jamoa ---
  team: (signal?: AbortSignal) => api.get('/dashboard/team', { signal, schema: teamResponse }),
  async extensions(signal?: AbortSignal): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    let cursor: string | null = null;
    do {
      const page: z.infer<typeof usersPage> = await api.get('/users', {
        query: cleanParams({ limit: 100, cursor: cursor ?? undefined }),
        signal,
        schema: usersPage,
      });
      for (const u of page.items) if (u.extension) out.set(u.id, u.extension);
      cursor = page.nextCursor;
    } while (cursor);
    return out;
  },

  // --- Jadval va dam olish (5.3, 5.4) ---
  schedules: (signal?: AbortSignal) => api.get('/schedules', { signal, schema: schedulesResponse }),
  schedule: (userId: string, signal?: AbortSignal) =>
    api.get(`/schedules/${enc(userId)}`, { signal, schema: scheduleDetailResponse }),
  putSchedule: (userId: string, body: SchedulePutBody) =>
    api.put(`/schedules/${enc(userId)}`, {
      body: schedulePutBody.parse(body),
      schema: scheduleDetailResponse,
    }),
  daysOff: (userId: string, from: string, to: string, signal?: AbortSignal) =>
    api.get('/days-off', { query: { userId, from, to }, signal, schema: daysOffResponse }),
  addDayOff: (body: { userId?: string; date: string }) =>
    api.post('/days-off', { body: dayOffBody.parse(body), schema: dayOffResponse }),
  cancelDayOff: (id: string) => api.delete<void>(`/days-off/${enc(id)}`),

  // --- Davomat (5.6–5.10) ---
  me: (signal?: AbortSignal) => api.get('/attendance/me', { signal, schema: attendanceMeResponse }),
  summary: (month: string, signal?: AbortSignal) =>
    api.get('/attendance/summary', {
      query: { month },
      signal,
      schema: attendanceSummaryResponse,
    }),
  days: (userId: string | undefined, month: string, signal?: AbortSignal) =>
    api.get('/attendance/days', {
      query: cleanParams({ userId, month }),
      signal,
      schema: attendanceDaysResponse,
    }),
  marks: (userId: string | undefined, date: string, signal?: AbortSignal) =>
    api.get('/attendance/marks', {
      query: cleanParams({ userId, date }),
      signal,
      schema: attendanceMarksResponse,
    }),
  addMark: (body: { userId: string; at: string; kind: 'IN' | 'OUT'; comment?: string }) =>
    api.post('/attendance/marks', {
      body: adminMarkBody.parse(body),
      schema: attendanceMarkSchema,
    }),
  deleteMark: (id: string) => api.delete<void>(`/attendance/marks/${enc(id)}`),
  check: (kind: 'in' | 'out', body: { lat?: number; lng?: number; accuracyM?: number }) =>
    api.post(`/attendance/check-${kind}`, {
      body: checkBody.parse(body),
      schema: attendanceMarkSchema,
    }),

  // --- Zona (5.6.5) ---
  zone: (signal?: AbortSignal) =>
    api.get('/attendance/zone', { signal, schema: attendanceZoneResponse }),
  addCurrentNetwork: (label?: string) =>
    api.post('/attendance/zone/networks/current', {
      body: label ? { label } : {},
      schema: attendanceZoneResponse,
    }),
  removeNetwork: (ip: string) => api.delete<void>(`/attendance/zone/networks/${enc(ip)}`),
  addLocation: (body: { name: string; lat: number; lng: number }) =>
    api.post('/attendance/zone/locations', {
      body: zoneLocationBody.parse(body),
      schema: zoneLocationResponse,
    }),
  removeLocation: (id: string) => api.delete<void>(`/attendance/zone/locations/${enc(id)}`),

  // --- Oylik (5.12–5.14) ---
  payrollList: (month: string, signal?: AbortSignal) =>
    api.get('/payroll', { query: { month }, signal, schema: payrollListResponse }),
  payrollCard: (userId: string, month: string, live: boolean, signal?: AbortSignal) =>
    api.get(`/payroll/${enc(userId)}`, {
      query: cleanParams({ month, live: live || undefined }),
      signal,
      schema: payrollCardResponse,
    }),
  async payrollDetails<C extends PayrollDetailComponent>(
    userId: string,
    q: { month: string; component: C; live: boolean; cursor?: string | undefined },
    signal?: AbortSignal,
  ) {
    const r = await api.get(`/payroll/${enc(userId)}/details`, {
      query: cleanParams({
        month: q.month,
        component: q.component,
        cursor: q.cursor,
        limit: 50,
        live: q.live || undefined,
      }),
      signal,
      schema: payrollDetailsResponse,
    });
    const row = PAYROLL_DETAIL_ROW_SCHEMAS[q.component] as unknown as z.ZodType<
      z.infer<(typeof PAYROLL_DETAIL_ROW_SCHEMAS)[C]>
    >;
    return { ...r, items: r.items.map((i) => row.parse(i)) };
  },
  putAdjustment: (userId: string, body: { month: string; profitUsd: string }) =>
    api.put(`/payroll/${enc(userId)}/adjustment`, {
      body: adjustmentBody.parse(body),
      schema: payrollAdjustmentResponse,
    }),
  addFine: (userId: string, body: { month: string; amountUsd: string; reason?: string }) =>
    api.post(`/payroll/${enc(userId)}/fines`, {
      body: fineBody.parse(body),
      schema: payrollFineResponse,
    }),
  deleteFine: (id: string) => api.delete<void>(`/payroll/fines/${enc(id)}`),
  closeMonth: (userId: string, month: string) =>
    api.post(`/payroll/${enc(userId)}/close`, { body: { month }, schema: payrollClosureSchema }),
  closures: (userId: string, all: boolean, signal?: AbortSignal) =>
    api.get(`/payroll/${enc(userId)}/closures`, {
      query: cleanParams({ all: all || undefined }),
      signal,
      schema: payrollClosuresResponse,
    }),
  closure: (id: string, signal?: AbortSignal) =>
    api.get(`/payroll/closures/${enc(id)}`, { signal, schema: payrollClosureDetailResponse }),
  closureCsv: (id: string) => api.download(`/payroll/closures/${enc(id)}/export.csv`),
  deleteClosure: (id: string) => api.delete<void>(`/payroll/closures/${enc(id)}`, { body: {} }),

  // --- Sozlamalar (5.21) va kurs (5.12.2) ---
  settings: (signal?: AbortSignal) => api.get('/settings', { signal, schema: settingsList }),
  patchSettings: (items: SettingsPatchBody['items']) =>
    api.patch('/settings', { body: settingsPatchBody.parse({ items }), schema: settingsList }),
  brands: (signal?: AbortSignal) => api.get('/brands', { signal, schema: brandsResponse }),
  rate: (signal?: AbortSignal) =>
    api.get('/exchange-rates/current', { signal, schema: rateResponse }),
  setRate: (rate: string) =>
    api.post('/exchange-rates', { body: exchangeRateBody.parse({ rate }) }),
};
