// Test fabrikalari: backend `listNotifications` qatori shakli (3.16.5).
import { uuid } from '@/lib/uuid';
import { notificationItemSchema, type Badges, type NotificationItem } from '../types';

let n = 0;

export function makeNotification(over: Partial<NotificationItem> = {}): NotificationItem {
  n += 1;
  const at = new Date(Date.UTC(2026, 11, 15, 9, 0, 0) - n * 60_000).toISOString();
  return notificationItemSchema.parse({
    id: uuid(),
    type: 'NEW_DEAL',
    segment: 'RETAIL',
    client: { id: uuid(), name: `Mijoz ${n}` },
    dealId: null,
    taskId: null,
    data: {},
    count: 1,
    isRead: false,
    createdAt: at,
    lastAt: at,
    ...over,
  });
}

export function makeBadges(over: Partial<Badges> = {}): Badges {
  return { conversationsUnread: 0, tasksOverdue: 0, notificationsUnread: 0, ...over };
}
