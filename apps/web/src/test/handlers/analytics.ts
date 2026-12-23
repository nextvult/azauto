import { http, HttpResponse } from 'msw';
import { API } from '../api';

/**
 * 7-modul standart javoblari (tz/09): Shell adminda tizim holati belgisini (`GET /system/status/summary`)
 * va bosh sahifa `/` — Ish stoli (`GET /dashboard`, `GET /dashboard/team`) ni so'raydi. Standart: muammo
 * yo'q, bo'sh bloklar. Test `server.use(createDashboardHandlers({...}))` bilan almashtiradi.
 */
export function createSystemSummaryHandlers(
  summary: Partial<{
    overall: string;
    crit: number;
    warn: number;
    stale: boolean;
    top: unknown[];
  }> = {},
) {
  return [
    http.get(`${API}/system/status/summary`, () =>
      HttpResponse.json({ overall: 'OK', crit: 0, warn: 0, stale: false, top: [], ...summary }),
    ),
  ];
}

export function createDashboardHandlers(over: Record<string, unknown> = {}) {
  return [
    http.get(`${API}/dashboard`, () =>
      HttpResponse.json({
        view: 'OWN',
        date: '2026-12-23',
        tasks: { overdue: 0, today: 0, upcoming: 0 },
        deals: { byStage: [], needsReplyCount: 0, unsortedCount: 0, newToday: 0, wonToday: 0 },
        orders: { count: 0, sumUzs: '0.00' },
        ...over,
      }),
    ),
    http.get(`${API}/dashboard/team`, () => HttpResponse.json({ date: '2026-12-23', items: [] })),
  ];
}

export const analyticsHandlers = [...createSystemSummaryHandlers(), ...createDashboardHandlers()];
