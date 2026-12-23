// Backend yo'llari (3.16.5, 3.19.1; `apps/api/src/modules/tasks/tasks.routes.ts`).
import { api } from '@/api/client';
import type { Badges } from './types';

/** Panelda bir sahifa (backend: 1–100, standart 50). */
export const NOTIFICATIONS_PAGE_SIZE = 30;
export const NOTIFICATIONS_PATH = '/notifications';

/** `POST /notifications/:id/read` → 204; boshqa xodim qatori → 404 `NOTIFICATION_NOT_FOUND`. */
export function markNotificationRead(id: string): Promise<void> {
  return api.post<void>(`/notifications/${encodeURIComponent(id)}/read`);
}

/** `POST /notifications/read-all` → 204. */
export function markAllNotificationsRead(): Promise<void> {
  return api.post<void>('/notifications/read-all');
}

/** `GET /badges` → `{ conversationsUnread, tasksOverdue, notificationsUnread }`. */
export function fetchBadges(signal?: AbortSignal): Promise<Badges> {
  return api.get<Badges>('/badges', { signal });
}
