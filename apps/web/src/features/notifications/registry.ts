// Bildirishnoma turi → ovoz, push, havola (3.16.2, S.4.3). 3-modul turlari shared'dagi
// `DEFAULT_NOTIFICATION_TYPES` dan; boshqa modullar turlari (S.4.3 jadvali) shared'da yo'q — shu yerda.
import { DEFAULT_NOTIFICATION_TYPES, type NotificationSound } from '@azauto/shared';
import { isInternalPath } from '@/lib/internalPath';
import type { NotificationItem } from './types';

type TypeMeta = { sound?: NotificationSound; push: boolean };

/** S.4.3: 6–9-modullar turlari (ular `registerNotificationType` bilan backendda qo'shiladi). */
const OTHER_MODULE_TYPES: Record<string, TypeMeta> = {
  AUTOMATION_RULE_FAILING: { push: false },
  MONITOR_ALERT: { push: true, sound: 'alert' },
  DATA_JOB_FINISHED: { push: false },
  DELIVERY_DELIVERED: { push: false },
  DELIVERY_DELIVERED_SHORT: { push: false },
  DELIVERY_RETURNED: { push: false },
  COURIER_INACTIVE: { push: false },
  MASTER_WORK_PENDING: { push: false },
  SHOP_ORDER_CREATED: { push: true, sound: 'message' },
  SHOP_ORDER_CANCELLED: { push: false, sound: 'message' },
  COACH_DAILY_REPORT: { push: true },
};

const META: Record<string, TypeMeta> = {
  ...OTHER_MODULE_TYPES,
  ...Object.fromEntries(
    DEFAULT_NOTIFICATION_TYPES.map((d) => [
      d.code,
      { push: d.push, ...(d.sound ? { sound: d.sound } : {}) },
    ]),
  ),
};

/** Ovoz turi (F.12.3); belgilanmagan yoki noma'lum tur — ovozsiz. */
export function soundForType(type: string): NotificationSound | undefined {
  return META[type]?.sound;
}

/** Bu tur Web Push bilan ham keladimi (F.13.6: push yoqiq bo'lsa ekran bildirishnomasi takrorlanmaydi). */
export function isPushType(type: string): boolean {
  return META[type]?.push === true;
}

/** Ma'lum tur (matni i18n'da bor). */
export function isKnownType(type: string): boolean {
  return type in META;
}

/** Chat bilan bog'liq turlar: mijoz kartasi suhbat bilan ochiladi (backend push `url` i bilan bir xil). */
const CHAT_TYPES = new Set(['NEW_MESSAGE', 'MENTION', 'MESSAGE_FAILED', 'NO_REPLY']);

/** Mijozsiz turlar: tegishli bo'lim (modul ulanmagan bo'lsa sahifa 404 — server shu turni yubormaydi). */
const SECTION_BY_TYPE: Record<string, string> = {
  DEAL_ASSIGNED: '/clients',
  MONITOR_ALERT: '/settings/system',
  AUTOMATION_RULE_FAILING: '/settings/auto-messages',
  // «Kuryer va usta» sahifasi olib tashlangan (2026-12-16): yetkazish holati — buyurtmada;
  // kuryer/usta turlarining alohida bo'limi yo'q (faqat o'qildi).
  DELIVERY_DELIVERED: '/orders',
  DELIVERY_DELIVERED_SHORT: '/orders',
  DELIVERY_RETURNED: '/orders',
  SHOP_ORDER_CREATED: '/orders',
  SHOP_ORDER_CANCELLED: '/orders',
  COACH_DAILY_REPORT: '/analytics',
};

/**
 * «Ochish» qayerga olib boradi (manba 3.5: mijoz kartasi). Tartib: `data.url` (ichki yo'l bo'lsa) →
 * mijoz kartasi → vazifalar → tur bo'yicha bo'lim. `null` — o'tish yo'q (faqat o'qildi).
 */
export function notificationLink(
  n: Pick<NotificationItem, 'type' | 'client' | 'taskId' | 'data'>,
): string | null {
  if (isInternalPath(n.data.url)) return n.data.url;
  if (n.client) {
    const base = `/clients/${encodeURIComponent(n.client.id)}`;
    return CHAT_TYPES.has(n.type) ? `${base}?open=chat` : base;
  }
  if (n.taskId) return '/tasks';
  return SECTION_BY_TYPE[n.type] ?? null;
}
