import { getCompanyTimezone, getSetting } from '../modules/settings/settings.service.js';
import { isWithinWorkHours } from './time.js';

/**
 * Smena interfeysi (S.2.6). Interfeys 0-modulda, egasi 5-modul: u ishga tushishda
 * `registerShiftProvider` bilan xodim jadvali va dam olish kunlarini hisobga oluvchi
 * provayderni o'rnatadi. Ungacha standart provayder ishlaydi: `company.workHours`, dam olish kunisiz.
 */
export interface ShiftProvider {
  isOnShift(userId: string, at?: Date): Promise<boolean>;
  filterOnShift(userIds: string[], at?: Date): Promise<string[]>;
  getUpcomingDaysOff(userIds: string[], limit?: number): Promise<Record<string, string[]>>;
}

async function withinCompanyHours(at: Date): Promise<boolean> {
  const [tz, hours] = await Promise.all([getCompanyTimezone(), getSetting('company.workHours')]);
  return isWithinWorkHours(at, tz, hours);
}

export const defaultShiftProvider: ShiftProvider = {
  isOnShift: (_userId, at = new Date()) => withinCompanyHours(at),
  filterOnShift: async (userIds, at = new Date()) =>
    (await withinCompanyHours(at)) ? userIds : [],
  getUpcomingDaysOff: () => Promise.resolve({}),
};

let provider: ShiftProvider = defaultShiftProvider;

export function registerShiftProvider(p: ShiftProvider): void {
  provider = p;
}

/** Faqat testlar uchun: standart provayderga qaytarish. */
export function resetShiftProvider(): void {
  provider = defaultShiftProvider;
}

/** 1, 3, 6-modullar faqat shu obyektni chaqiradi. */
export const shift: ShiftProvider = {
  isOnShift: (userId, at) => provider.isOnShift(userId, at),
  filterOnShift: (userIds, at) => provider.filterOnShift(userIds, at),
  getUpcomingDaysOff: (userIds, limit) => provider.getUpcomingDaysOff(userIds, limit),
};
