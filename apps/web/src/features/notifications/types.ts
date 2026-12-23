// Bildirishnoma va menyu sanoqlari javob turlari (backend 3.16.5, 3.19.1; `notifications.service.ts`
// `listNotifications` va `badges.ts` `getBadges`). Shared'da javob sxemasi yo'q (docs/frontend-sorovlar.md №1),
// shuning uchun shu yerda — backend DTO'siga aynan mos.
import { SEGMENTS } from '@azauto/shared';
import { z } from 'zod';

export const notificationItemSchema = z.object({
  id: z.string(),
  /** Turlar registridagi kod (3.16.2, S.4.3); noma'lum tur ham kelishi mumkin. */
  type: z.string(),
  segment: z.enum(SEGMENTS).nullable(),
  /** Mijoz nomi o'qishda qo'shiladi (nom o'zgarsa ham to'g'ri). */
  client: z.object({ id: z.string(), name: z.string() }).nullable(),
  dealId: z.string().nullable(),
  taskId: z.string().nullable(),
  /** Matn parametrlari (`text`, `count`, `channel`, `isComment`, …). */
  data: z.record(z.string(), z.unknown()),
  /** «× n» (manba 3.5). */
  count: z.number().int(),
  isRead: z.boolean(),
  createdAt: z.string(),
  lastAt: z.string(),
});
export type NotificationItem = z.infer<typeof notificationItemSchema>;

export type NotificationsPage = { items: NotificationItem[]; nextCursor: string | null };

/** `notification.updated` (3.16.4): birlashgan qator — yangi `count` va `lastAt`. */
export type NotificationUpdate = { id: string; count: number; lastAt: string };

/** `notifications.read` (3.16.5): aniq qatorlar yoki hammasi. */
export type NotificationsRead = { ids: string[] } | { all: true };

/** `GET /badges` kalitlari (3.19.1). Provayder ulanmagan modul kaliti `0`. */
export const BADGE_KEYS = ['conversationsUnread', 'tasksOverdue', 'notificationsUnread'] as const;
export type BadgeKey = (typeof BADGE_KEYS)[number];
export type Badges = Partial<Record<BadgeKey, number>> & Record<string, number>;
