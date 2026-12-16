/**
 * 5-modulning boshqa modullar uchun kanonik nomlari (S.3.6). 6 va 9-modullar (eslatmalar, bot)
 * shu fayldan import qiladi; 1, 3, 6-modullar smenani `lib/shift`, 7 va 8-modullar davomat va
 * faollikni `lib/staff` orqali oladi.
 */
export { recordActivity } from './activity.js';
export {
  attendanceReminders,
  attendanceService,
  getTodayAttendance,
} from './attendance.service.js';
export {
  cancelDayOff,
  filterOnShift,
  getUpcomingDaysOff,
  getWorkDay,
  isOnShift,
  listDayOffOptions,
  setDayOff,
  staffShiftProvider,
  type WorkDay,
} from './schedule.service.js';
export {
  getPayroll as getPayrollCard,
  listClosures as listPayrollClosures,
} from './payroll.service.js';
