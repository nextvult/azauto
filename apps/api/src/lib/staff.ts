/**
 * 5-modul (Xodimlar) bilan bog'lanish nuqtalari (S.2.12, S.3.6). Egasi 5-modul: u ishga tushishda
 * `registerStaffPort` bilan haqiqiy servislarni o'rnatadi. 7-modul faqat shu fayldagi `staff`
 * obyektini chaqiradi.
 *
 * Nega `lib/`da: 5 va 7-modullar parallel yozilgan (HOLAT.md), shuning uchun ular bir-birining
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
  kind: 'MESSAGE' | 'CALL';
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
