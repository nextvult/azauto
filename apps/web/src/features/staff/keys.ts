import type { PayrollDetailComponent, Segment } from '@azauto/shared';

// F.5.2: 5-modul key'lari faqat shu yerda. Tartib: ['staff', tur, ...parametrlar]; segmentga bog'liq
// ro'yxatlar (5.2.4: roster joriy segmentdan) segmentni kalit oxirida oladi (F.9.5). Realtime (F.6.2)
// prefiks bo'yicha bekor qiladi: `['staff', 'payroll-card']` — hamma oy va xodim.
export const staffKeys = {
  root: ['staff'] as const,
  /**
   * `GET /attendance/me` — yuqori panel tugmasi. `app/layout/TopBarActions.tsx` xuddi shu kalitni
   * ishlatadi (app qatlami feature'ni import qilmaydi, F.3.1).
   */
  me: ['staff', 'attendance-me'] as const,
  schedules: (s: Segment) => ['staff', 'schedules', s] as const,
  schedulesAll: ['staff', 'schedules'] as const,
  schedule: (userId: string) => ['staff', 'schedule', userId] as const,
  scheduleAll: ['staff', 'schedule'] as const,
  daysOff: (userId: string, from: string, to: string) =>
    ['staff', 'days-off', userId, from, to] as const,
  daysOffAll: ['staff', 'days-off'] as const,
  /** `GET /dashboard/team` (7-modul API) — «Jamoa» kartochkalari. */
  team: (s: Segment) => ['staff', 'team', s] as const,
  teamAll: ['staff', 'team'] as const,
  /** Ichki raqamlar uchun `GET /users` — `['users']` ostida: `/settings/users` dagi o'zgarish ham yangilaydi. */
  users: ['users', 'staff-directory'] as const,
  summary: (s: Segment, month: string) => ['staff', 'attendance-summary', s, month] as const,
  summaryAll: ['staff', 'attendance-summary'] as const,
  days: (userId: string, month: string) => ['staff', 'attendance-days', userId, month] as const,
  daysAll: ['staff', 'attendance-days'] as const,
  marks: (userId: string, date: string) => ['staff', 'attendance-marks', userId, date] as const,
  marksAll: ['staff', 'attendance-marks'] as const,
  zone: ['staff', 'zone'] as const,
  payrollList: (s: Segment, month: string) => ['staff', 'payroll-list', s, month] as const,
  payrollListAll: ['staff', 'payroll-list'] as const,
  payrollCard: (userId: string, month: string, live: boolean) =>
    ['staff', 'payroll-card', userId, month, live] as const,
  payrollCardAll: ['staff', 'payroll-card'] as const,
  payrollDetails: (
    userId: string,
    month: string,
    component: PayrollDetailComponent,
    live: boolean,
  ) => ['staff', 'payroll-details', userId, month, component, live] as const,
  payrollDetailsAll: ['staff', 'payroll-details'] as const,
  closures: (userId: string, all: boolean) => ['staff', 'closures', userId, all] as const,
  closuresAll: ['staff', 'closures'] as const,
  closure: (id: string) => ['staff', 'closure', id] as const,
  /** «Oylik stavkalari»: `GET /settings`, `GET /brands`, `GET /exchange-rates/current`. */
  settings: ['staff', 'settings'] as const,
  brands: ['staff', 'brands'] as const,
  rate: ['staff', 'rate'] as const,
};
