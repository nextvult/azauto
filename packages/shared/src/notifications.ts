import { z } from 'zod';

/**
 * 3-modul bildirishnomalari: turlar registri ta'rifi (3.16.2, S.4.3), push va so'rov sxemalari.
 * `Notification.type` — `String`: boshqa modullar o'z turlarini `registerNotificationType` bilan
 * qo'shadi (S.10, 18-qaror).
 */

export type NotificationAudience = 'CLIENT' | 'TARGETED';
export type NotificationRetention = 'SHORT' | 'LONG';
export type NotificationSound = 'message' | 'alert' | 'form';

export interface NotificationTypeDef {
  code: string;
  audience: NotificationAudience;
  /** Push yuboriladimi (faqat asosiy qabul qiluvchilarga, admin nusxasiga emas). */
  push: boolean;
  retention: NotificationRetention;
  sound?: NotificationSound;
}

/** 3-modul o'zi yaratadigan va 6-modul `NO_REPLY` turi (S.4.3 jadvali). */
export const DEFAULT_NOTIFICATION_TYPES: readonly NotificationTypeDef[] = [
  { code: 'NEW_MESSAGE', audience: 'CLIENT', push: true, retention: 'SHORT', sound: 'message' },
  { code: 'MISSED_CALL', audience: 'CLIENT', push: true, retention: 'LONG', sound: 'alert' },
  { code: 'FORM_SUBMITTED', audience: 'CLIENT', push: true, retention: 'LONG', sound: 'form' },
  { code: 'NO_REPLY', audience: 'TARGETED', push: false, retention: 'LONG', sound: 'alert' },
  { code: 'NEW_DEAL', audience: 'CLIENT', push: false, retention: 'LONG', sound: 'message' },
  { code: 'DEAL_ASSIGNED', audience: 'TARGETED', push: false, retention: 'LONG' },
  { code: 'STAFF_INTERVENED', audience: 'TARGETED', push: false, retention: 'LONG' },
  { code: 'MENTION', audience: 'TARGETED', push: false, retention: 'LONG', sound: 'message' },
  { code: 'MESSAGE_FAILED', audience: 'TARGETED', push: false, retention: 'LONG', sound: 'alert' },
  { code: 'COMPLAINT', audience: 'CLIENT', push: false, retention: 'LONG', sound: 'alert' },
  { code: 'PRODUCT_REQUEST', audience: 'CLIENT', push: false, retention: 'LONG' },
];

export const PUSH_TYPES = ['WEBPUSH', 'FCM'] as const;
export type PushType = (typeof PUSH_TYPES)[number];

/** Push matni (3.17.5): 4 KB dan kichik. */
export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

// --- So'rov sxemalari (3.16.5, 3.17.3) ---

export const notificationsQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type NotificationsQuery = z.infer<typeof notificationsQuery>;

export const pushSubscribeBody = z.object({
  type: z.enum(PUSH_TYPES).default('WEBPUSH'),
  endpoint: z.string().trim().min(1).max(2000),
  keys: z
    .object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) })
    .optional(),
});
export type PushSubscribeBody = z.infer<typeof pushSubscribeBody>;

export const pushUnsubscribeBody = z.object({ endpoint: z.string().trim().min(1).max(2000) });
