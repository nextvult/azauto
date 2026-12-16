import { memo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/format';
import { Button, VisuallyHidden } from '@/ui';
import { notificationText } from '../text';
import type { NotificationItem } from '../types';
import { NotificationTypeIcon } from './icons';

export type NotificationRowProps = {
  item: NotificationItem;
  locale: string;
  timeZone: string;
  onOpen: (n: NotificationItem) => void;
};

/** Manba 3.5: matn, takrorlangan bo'lsa «× n», vaqt, mijoz ismi va «Ochish». */
export const NotificationRow = memo(function NotificationRow({
  item,
  locale,
  timeZone,
  onOpen,
}: NotificationRowProps): ReactNode {
  const { t } = useTranslation('notifications');
  const { title, body } = notificationText(t, item);
  return (
    <article className="notif-row" data-unread={item.isRead ? undefined : 'true'}>
      <NotificationTypeIcon type={item.type} />
      <div className="notif-row__main">
        <p className="notif-row__title">
          {!item.isRead && <VisuallyHidden>{t('unread')}: </VisuallyHidden>}
          {title}
          {item.count > 1 && (
            <span className="notif-row__count"> {t('times', { count: item.count })}</span>
          )}
        </p>
        {body && <p className="notif-row__body">{body}</p>}
        <p className="notif-row__meta">
          {item.client && <span className="notif-row__client">{item.client.name}</span>}
          {item.client && <span className="notif-row__sep" aria-hidden="true" />}
          <time dateTime={item.lastAt}>
            {formatDate(item.lastAt, { locale, timeZone, style: 'datetime' })}
          </time>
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
