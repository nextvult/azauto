// Bildirishnomalar feature'ining tashqi eksportlari (asosiy sessiya `app/` qatlamida ulaydi).
export { NotificationsPanel } from './components/NotificationsPanel';
export { registerNotificationsRealtime } from './realtime';
export { useBadges, useBadgeCount, getBadge } from './badges';
export { initSoundUnlock, playNotificationSound } from './sound';
export { badgeKeys, notificationKeys } from './keys';
export type { BadgeKey, Badges, NotificationItem } from './types';
