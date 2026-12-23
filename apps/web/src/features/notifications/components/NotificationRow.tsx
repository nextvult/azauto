import { memo, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/format';
import { Button, VisuallyHidden } from '@/ui';
import { notificationText } from '../text';
import { notificationTime } from '../time';
import type { NotificationItem } from '../types';
import { NotificationTypeIcon } from './icons';

export type NotificationRowProps = {
  item: NotificationItem;
  locale: string;
  timeZone: string;
  onOpen: (n: NotificationItem) => void;
};

/** Manba (maket «· Instagram», «· OLX formasi»): kanal yoki forma manbasi nomi. */
function sourceOf(item: NotificationItem, t: TFunction): string | null {
  const { channel, leadSourceName } = item.data;
  if (typeof leadSourceName === 'string' && leadSourceName.trim()) return leadSourceName.trim();
  if (typeof channel === 'string' && channel) {
    return t(`channels.${channel}`, { defaultValue: '' }) || null;
  }
  return null;
}

/** Manba 3.5: matn, takrorlangan bo'lsa «× n», vaqt, mijoz ismi va «Ochish». */
export const NotificationRow = memo(function NotificationRow({
  item,
  locale,
  timeZone,
  onOpen,
}: NotificationRowProps): ReactNode {
  const { t } = useTranslation('notifications');
  const { title, body } = notificationText(t, item);
  const when = notificationTime(item.lastAt, new Date(), timeZone);
  const whenText =
    when.kind === 'date'
      ? formatDate(item.lastAt, { locale, timeZone, style: 'datetime' })
      : t(`time.${when.kind}`, when);
  const source = sourceOf(item, t);
  // «Forma arizasi — 5 daqiqa ichida…» + mijoz → «Forma arizasi: **Ism** — 5 daqiqa ichida…».
  const cut = item.client ? title.indexOf(' — ') : -1;
  const head = cut > 0 ? title.slice(0, cut) : title;
  const tail = cut > 0 ? title.slice(cut + 3) : null;
  return (
    <article className="notif-row" data-unread={item.isRead ? undefined : 'true'}>
      <NotificationTypeIcon type={item.type} />
      <div className="notif-row__main">
        {/* Maket `.bild-matn`: «Tur: **Mijoz** — «matn» × 3» bitta qatorda. */}
        <p className="notif-row__text">
          {!item.isRead && <VisuallyHidden>{t('unread')}: </VisuallyHidden>}
          <span className="notif-row__title">{head}</span>
          {item.client && (
            <>
              {': '}
              <b className="notif-row__client">{item.client.name}</b>
            </>
          )}
          {tail && ` — ${tail}`}
          {body && (
            <>
              {' — «'}
              <span className="notif-row__body">{body}</span>
              {'»'}
            </>
          )}
          {item.count > 1 && (
            <>
              {' '}
              <span className="notif-row__count">{t('times', { count: item.count })}</span>
            </>
          )}
        </p>
        <p className="notif-row__meta">
          <time dateTime={item.lastAt}>{whenText}</time>
          {source && ` · ${source}`}
        </p>
      </div>
      <Button
        className="notif-row__open"
        variant={item.isRead ? 'ghost' : 'secondary'}
        aria-label={t('openFor', { name: item.client?.name ?? title })}
        onClick={() => onOpen(item)}
      >
        {t('open')}
      </Button>
    </article>
  );
});
