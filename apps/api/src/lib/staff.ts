import type { Prisma } from '../generated/prisma/client.js';

/**
 * 5-modul (Xodimlar) bilan bog'lanish nuqtalari (S.2.12, S.3.6). Egasi 5-modul: u ishga tushishda
 * `registerStaffPort` bilan haqiqiy servislarni o'rnatadi. 7 va 8-modullar faqat shu fayldagi
 * `staff` obyektini chaqiradi, 5-modul esa 8-modul manbasini `getPayrollSource` orqali oladi.
 *
 * Nega `lib/`da: 5, 7 va 8-modullar parallel yozilgan (HOLAT.md), shuning uchun ular bir-birining
 * faylini import qilmaydi. Ulanmagan holatda xato tashlanmaydi (S.1.3): bo'sh natija qaytadi.
 */

export type AttendanceState = 'DAY_OFF' | 'AT_WORK' | 'LEFT' | 'NOT_ARRIVED';

export interface TodayAttendance {
  state: AttendanceState;
  firstAt?: Date;
  leftAt?: Date;
  lateMinutes?: number;
}

export interface ActivityInput {
  userId: string;
  at: Date;
  kind: 'MESSAGE' | 'CALL' | 'EXTERNAL';
  source?: string;
  inZone?: boolean;
}

export interface StaffPort {
  /** S.3.6 `getTodayAttendance`. `date` — mahalliy sana `YYYY-MM-DD`, berilmasa bugun. */
  getTodayAttendance(userIds: string[], date?: string): Promise<Map<string, TodayAttendance>>;
  /** S.3.6 `recordActivity`. */
  recordActivity(input: ActivityInput): Promise<void>;
}

const notConnected: StaffPort = {
  getTodayAttendance: () => Promise.resolve(new Map()),
  recordActivity: () => Promise.resolve(),
};

let port: StaffPort = notConnected;

export function registerStaffPort(p: StaffPort): void {
  port = p;
}

/** Faqat testlar uchun. */
export function resetStaffPort(): void {
  port = notConnected;
}

export const staff: StaffPort = {
  getTodayAttendance: (userIds, date) => port.getTodayAttendance(userIds, date),
  recordActivity: (input) => port.recordActivity(input),
};

// --- Oylik manbalari (S.2.12). Registr egasi 5-modul; `WORKS` manbasini 8-modul beradi. ---

export interface PayrollWorksSource {
  getMonthWorks(i: { userIds: string[]; month: string }): Promise<
    Record<
      string,
      {
        totalUzs: Prisma.Decimal;
        pendingUzs: Prisma.Decimal;
        pendingCount: number;
        items: Array<{
          id: string;
          at: Date;
          title: string;
          amountUzs: Prisma.Decimal;
          status: string;
          addedBy?: string;
        }>;
      }
    >
  >;
}

const payrollSources = new Map<'WORKS', PayrollWorksSource>();

export function registerPayrollSource(name: 'WORKS', impl: PayrollWorksSource): void {
  payrollSources.set(name, impl);
}

/** Ulanmagan bo'lsa `null` (5-modul buni «ishlar yo'q» deb hisoblaydi). */
export function getPayrollSource(name: 'WORKS'): PayrollWorksSource | null {
  return payrollSources.get(name) ?? null;
}

/** Faqat testlar uchun. */
export function resetPayrollSources(): void {
  payrollSources.clear();
}
