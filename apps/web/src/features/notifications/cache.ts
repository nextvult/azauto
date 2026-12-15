// Bildirishnoma keshi ustidagi SOF amallar (optimistic va socket hodisalari uchun, F.5.5, F.6.2).
// Hammasi idempotent (F.6.2.2): o'z amalimning aks-sadosi keshni ikki marta o'zgartirmaydi.
import type { InfiniteData } from '@tanstack/react-query';
import type {
  Badges,
  NotificationItem,
  NotificationsPage,
  NotificationsRead,
  NotificationUpdate,
} from './types';

export type NotificationsData = InfiniteData<NotificationsPage>;

function mapItems(
  data: NotificationsData,
  fn: (n: NotificationItem) => NotificationItem,
): NotificationsData {
  let changed = false;
  const pages = data.pages.map((p) => {
    let pageChanged = false;
    const items = p.items.map((n) => {
      const next = fn(n);
      if (next !== n) pageChanged = true;
      return next;
    });
    if (!pageChanged) return p;
    changed = true;
    return { ...p, items };
  });
  return changed ? { ...data, pages } : data;
}

function without(data: NotificationsData, id: string): NotificationsData {
  return {
    ...data,
    pages: data.pages.map((p) =>
      p.items.some((n) => n.id === id) ? { ...p, items: p.items.filter((n) => n.id !== id) } : p,
    ),
  };
}

export function findNotification(
  data: NotificationsData | undefined,
  id: string,
): NotificationItem | undefined {
  for (const p of data?.pages ?? []) {
    const hit = p.items.find((n) => n.id === id);
    if (hit) return hit;
  }
  return undefined;
}

/** `notification.created`: ro'yxat boshiga (eng yangisi tepada, manba 3.5). Bor bo'lsa — almashtirib tepaga. */
export function prependNotification(
  data: NotificationsData | undefined,
  item: NotificationItem,
): NotificationsData | undefined {
  if (!data || data.pages.length === 0) return data;
  const rest = without(data, item.id);
  const [first, ...others] = rest.pages;
  return { ...rest, pages: [{ ...first!, items: [item, ...first!.items] }, ...others] };
}

/**
 * `notification.updated` (× n birlashdi): `count`, `lastAt` yangilanadi va qator tepaga chiqadi
 * (`lastAt desc`). Topilmasa `found: false` — ro'yxat bekor qilinadi.
 */
export function applyNotificationUpdate(
  data: NotificationsData | undefined,
  u: NotificationUpdate,
): { data: NotificationsData | undefined; found: boolean } {
  const current = findNotification(data, u.id);
  if (!data || !current) return { data, found: false };
  if (current.count === u.count && current.lastAt === u.lastAt) return { data, found: true };
  return {
    data: prependNotification(data, {
      ...current,
      count: u.count,
      lastAt: u.lastAt,
      isRead: false,
    }),
    found: true,
  };
}

/** `notifications.read` (`{ ids }` yoki `{ all: true }`) va optimistic o'qildi. */
export function applyRead(
  data: NotificationsData | undefined,
  read: NotificationsRead,
): NotificationsData | undefined {
  if (!data) return data;
  const ids = 'ids' in read ? new Set(read.ids) : null;
  return mapItems(data, (n) => (n.isRead || (ids && !ids.has(n.id)) ? n : { ...n, isRead: true }));
}

/** Optimistic: o'qilmaganlar sanog'i `n` ga kamayadi (0 dan pastga tushmaydi). */
export function decrementUnread(badges: Badges | undefined, n: number): Badges | undefined {
  if (!badges) return badges;
  const current = badges.notificationsUnread ?? 0;
  return { ...badges, notificationsUnread: Math.max(0, current - n) };
}

/** Optimistic «Hammasini o'qildi». */
export function clearUnread(badges: Badges | undefined): Badges | undefined {
  return badges ? { ...badges, notificationsUnread: 0 } : badges;
}
