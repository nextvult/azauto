// Bildirishnoma matni: backend matn emas, tur kodi va parametr beradi (A.4.10, F.12.1).
import type { TFunction } from 'i18next';
import { isKnownType } from './registry';
import type { NotificationItem } from './types';

export type NotificationText = { title: string; body: string | null };

/** Qisqa matn 180 belgigacha (3.16.1). */
const MAX_BODY = 180;

/** `t` — `notifications` namespace'i bilan (`useTranslation('notifications')` yoki `i18n.getFixedT`). */
export function notificationText(
  t: TFunction,
  n: Pick<NotificationItem, 'type' | 'data'>,
): NotificationText {
  const count = typeof n.data.count === 'number' ? n.data.count : 1;
  let title: string;
  if (!isKnownType(n.type)) title = t('notifications:types.unknown');
  else if (n.type === 'DEAL_ASSIGNED' && count > 1)
    title = t('notifications:dealAssignedMany', { count });
  else if (n.type === 'NEW_MESSAGE' && n.data.isComment === true)
    title = t('notifications:newComment');
  else title = t(`notifications:types.${n.type}`);
  const text = typeof n.data.text === 'string' ? n.data.text.trim() : '';
  return { title, body: text ? text.slice(0, MAX_BODY) : null };
}

/**
 * Bir qatorli yozuv (maket `.bild-matn`, toast): «Forma arizasi: Ism — 5 daqiqa ichida…»,
 * «Yangi xabar: Ism — «matn»». Mijoz yo'q bo'lsa — sarlavha (va matn).
 */
export function notificationLine(
  { title, body }: NotificationText,
  client: string | null | undefined,
): string {
  const quoted = body ? ` — «${body}»` : '';
  if (!client) return `${title}${quoted}`;
  const cut = title.indexOf(' — ');
  const head = cut > 0 ? title.slice(0, cut) : title;
  const tail = cut > 0 ? ` — ${title.slice(cut + 3)}` : '';
  return `${head}: ${client}${tail}${quoted}`;
}
