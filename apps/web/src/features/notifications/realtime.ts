// F.6.2: `notification.created`, `notification.updated`, `notifications.read`, `badges.changed`
// (3.22.2). Ro'yxat keshi to'g'ridan-to'g'ri yoziladi (arzon va aniq), sanoqlar bekor qilinadi.
// Yangi bildirishnoma: toast + ovoz (F.12.3); sahifa orqa fonda — ekran bildirishnomasi (F.13.6).
import { isSoundEnabled } from '@/app/preferences';
import { i18n, loadNamespaces } from '@/i18n';
import { isPageHidden, isPushActive, showDesktopNotification } from '@/pwa';
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { toast } from '@/ui';
import {
  applyNotificationUpdate,
  applyRead,
  findNotification,
  prependNotification,
  type NotificationsData,
} from './cache';
import { badgeKeys, notificationKeys } from './keys';
import { openNotification } from './open';
import { isPushType, soundForType } from './registry';
import { initSoundUnlock, playNotificationSound } from './sound';
import { notificationText } from './text';
import { notificationItemSchema, type NotificationItem, type NotificationsRead } from './types';

async function textOf(n: NotificationItem) {
  // Namespace lazy: socket hodisasi panel ochilmasdan oldin kelishi mumkin.
  await loadNamespaces('notifications');
  return notificationText(i18n.t.bind(i18n), n);
}

function announce(n: NotificationItem): void {
  const kind = soundForType(n.type);
  if (kind) playNotificationSound(kind);

  void textOf(n).then(({ title, body }) => {
    const client = n.client?.name;
    toast.info(client ? i18n.t('notifications:withClient', { client, text: title }) : title);

    // F.13.6: ovoz yoqiq va sahifa orqa fonda. Web Push shu turni o'zi ko'rsatadi — takrorlanmasin.
    if (!isSoundEnabled() || !isPageHidden()) return;
    if (isPushActive() && isPushType(n.type)) return;
    showDesktopNotification({
      title: client ?? title,
      body: client ? [title, body].filter(Boolean).join(' — ') : (body ?? ''),
      // Backend push `tag` i bilan bir xil: bir nechta tab yoki push bilan takrorlanmaydi.
      tag: n.client ? `client:${n.client.id}:${n.type}` : `notification:${n.id}`,
      onClick: () => openNotification(n),
    });
  });
}

function onCreated(payload: unknown, ctx: RealtimeContext): void {
  const parsed = notificationItemSchema.safeParse(payload);
  if (!parsed.success) {
    // Shakl kutilganidan farq qilsa — server haqiqatidan qayta olinadi.
    ctx.invalidate(notificationKeys.all);
    return;
  }
  const n = parsed.data;
  ctx.queryClient.setQueryData<NotificationsData>(notificationKeys.list(), (d) =>
    prependNotification(d, n),
  );
  announce(n);
}

function onUpdated(
  payload: { id: string; count: number; lastAt: string },
  ctx: RealtimeContext,
): void {
  const key = notificationKeys.list();
  const before = ctx.queryClient.getQueryData<NotificationsData>(key);
  const { data, found } = applyNotificationUpdate(before, payload);
  if (!found) {
    ctx.invalidate(notificationKeys.all);
    // Turi noma'lum: umumiy xabar signali (× n — yana bir xabar keldi).
    playNotificationSound('message');
    return;
  }
  ctx.queryClient.setQueryData(key, data);
  const n = findNotification(data, payload.id);
  const kind = n ? soundForType(n.type) : undefined;
  if (kind) playNotificationSound(kind);
}

function onRead(payload: NotificationsRead, ctx: RealtimeContext): void {
  ctx.queryClient.setQueryData<NotificationsData>(notificationKeys.list(), (d) =>
    applyRead(d, payload),
  );
}

/**
 * Asosiy sessiya ulaydi (`connectSocket` dagi `registerCoreHandlers` yonida yoki ilova
 * ishga tushganda). Ovoz «ochilishi» (birinchi bosish) tinglovchisi ham shu yerda ulanadi.
 */
export function registerNotificationsRealtime(): () => void {
  const offUnlock = initSoundUnlock();
  const off = registerRealtimeHandlers({
    'notification.created': (p, ctx) => onCreated(p, ctx),
    'notification.updated': (p, ctx) => onUpdated(p, ctx),
    'notifications.read': (p, ctx) => onRead(p, ctx),
    // 3.19.2: `keys` qaysi bo'lishidan qat'i nazar bitta `GET /badges` (hamma kalit bir javobda).
    'badges.changed': (_p, ctx) => ctx.invalidate(badgeKeys.all),
  });
  return () => {
    off();
    offUnlock();
  };
}
