import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEscStack } from '@/lib/hotkeys';
import { PushPrompt } from '@/pwa';
import { Badge, Button } from '@/ui';
import { useBadgeCount } from '../badges';
import { useOpenNotification, useRegisterNotificationOpener } from '../open';
import { useMarkAllNotificationsRead } from '../queries';
import type { NotificationItem } from '../types';
import { NotificationsList } from './NotificationsList';
import '../notifications.css';

/** Mazmun: sarlavha, «Hammasini o'qildi», ro'yxat. Panelda ham, `/notifications` sahifasida ham. */
export function NotificationsContent(props: {
  onOpened?: () => void;
  /** `/notifications` sahifasida nomni yuqori panel beradi, shu yerda takrorlanmaydi. */
  hideTitle?: boolean;
}): ReactNode {
  const { t } = useTranslation('notifications');
  const unread = useBadgeCount('notificationsUnread');
  const markAll = useMarkAllNotificationsRead();
  const open = useOpenNotification();
  const { onOpened } = props;
  const onOpen = useCallback(
    (n: NotificationItem) => {
      open(n);
      onOpened?.();
    },
    [open, onOpened],
  );
  return (
    <>
      <header className="notif-panel__header">
        {!props.hideTitle && <h2>{t('title')}</h2>}
        <Button
          variant="ghost"
          loading={markAll.isPending}
          disabled={!unread}
          onClick={() => markAll.mutate()}
        >
          {t('markAllRead')}
        </Button>
      </header>
      <NotificationsList onOpen={onOpen} />
    </>
  );
}

/**
 * Yuqori paneldagi qo'ng'iroq 🔔 (manba 3.2, 3.5; F.12.6 `TopBar.slots.notifications`): o'qilmaganlar
 * soni (99 dan oshsa «99+»), bosilsa bildirishnomalar oynasi. Doim chizilgani uchun ekran
 * bildirishnomasidan «Ochish» va Web Push taklifi ham shu yerda ulanadi (ovoz yoqilganda ekran
 * bildirishnomasi ruxsati — xodim menyusida, `UserMenu`).
 */
export function NotificationsPanel(): ReactNode {
  const { t } = useTranslation('notifications');
  const unread = useBadgeCount('notificationsUnread');
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  useRegisterNotificationOpener(useOpenNotification());
  useEscStack(() => setOpen(false), open);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const label = unread ? t('bellUnread', { count: unread }) : t('bell');

  return (
    <div className="notif-bell" ref={rootRef}>
      <Button
        variant="ghost"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="notif-bell__icon" aria-hidden="true" data-icon="bell" />
        {unread && (
          <span aria-hidden="true">
            <Badge tone="danger">{unread > 99 ? '99+' : String(unread)}</Badge>
          </span>
        )}
      </Button>
      {open && (
        <div id={panelId} className="notif-panel" role="dialog" aria-label={t('title')}>
          <NotificationsContent onOpened={() => setOpen(false)} />
        </div>
      )}
      <PushPrompt />
    </div>
  );
}

export default NotificationsPanel;
