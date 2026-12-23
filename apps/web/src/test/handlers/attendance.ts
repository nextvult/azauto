import { http, HttpResponse } from 'msw';
import { API } from '../api';

type AttendanceMe = {
  tracked: boolean;
  zoneConfigured: boolean;
  open: boolean;
  since?: string;
  leftToday: boolean;
  lastOutAt?: string;
};

/**
 * `GET /attendance/me` (tz/07 5.8.4): yuqori paneldagi davomat tugmasi (F.12.6) `attendance.self`
 * bo'lgan har xodimda so'raydi — standart «hali kelmagan». Test o'z holatini
 * `server.use(createAttendanceHandlers({ open: true, since }))` bilan beradi.
 */
export function createAttendanceHandlers(me: Partial<AttendanceMe> = {}) {
  return [
    http.get(`${API}/attendance/me`, () =>
      HttpResponse.json({
        tracked: true,
        zoneConfigured: true,
        open: false,
        leftToday: false,
        ...me,
      }),
    ),
  ];
}

export const attendanceHandlers = createAttendanceHandlers();
