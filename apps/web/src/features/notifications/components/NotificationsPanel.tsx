import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useEscStack } from '@/lib/hotkeys';
import { PushPrompt } from '@/pwa';
import { Badge, Button, usePresence } from '@/ui';
import { useBadgeCount } from '../badges';
import { useOpenNotification, useRegisterNotificationOpener } from '../open';
import { useMarkAllNotificationsRead } from '../queries';
import type { NotificationItem } from '../types';
import { IconBell, IconCheckDouble } from './icons';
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
        {unread ? (
          <span className="notif-panel__new">{t('newCount', { count: unread })}</span>
        ) : null}
        <Button
          variant="ghost"
          className="notif-panel__mark"
          loading={markAll.isPending}
          disabled={!unread}
          onClick={() => markAll.mutate()}
        >
          <IconCheckDouble />
          {t('markAllRead')}
        </Button>
      </header>
      <NotificationsList onOpen={onOpen} />
    </>
  );
}

/**
 * Yuqori paneldagi qo'ng'iroq (manba 3.2, 3.5; F.12.6 `TopBar.slots.notifications`): o'qilmaganlar
 * soni (99 dan oshsa «99+»), bosilsa bildirishnomalar oynasi. Doim chizilgani uchun ekran
 * bildirishnomasidan «Ochish» va Web Push taklifi ham shu yerda ulanadi (ovoz yoqilganda ekran
 * bildirishnomasi ruxsati — xodim menyusida, `UserMenu`).
 */
export function NotificationsPanel(): ReactNode {
  const { t } = useTranslation('notifications');
  const unread = useBadgeCount('notificationsUnread');
  const [open, setOpen] = useState(false);
  // Yopilganda panel qisqa so'nib yo'qoladi (`data-state="closed"`, `inert`).
  const { mounted, closing } = usePresence(open);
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

  // Ko'rinadigan sanoq («99+») tugma nomida ham bo'lsin (axe `label-content-name-mismatch`).
  const shown = unread ? (unread > 99 ? '99+' : String(unread)) : null;
  const label = unread ? t('bellUnread', { count: unread, shown }) : t('bell');

  return (
    <div className="notif-bell" ref={rootRef}>
      <Button
        variant="ghost"
        className="notif-bell__button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {/* Maketdagi qo'ng'iroq belgisi (inline SVG): sanoq 0 bo'lsa ham tugma ko'rinib turadi. */}
        <span className="notif-bell__icon" aria-hidden="true" data-icon="bell">
          <IconBell />
        </span>
        {unread && (
          <span className="notif-bell__count" aria-hidden="true">
            <Badge tone="danger">{shown}</Badge>
          </span>
        )}
      </Button>
      {mounted && (
        <div
          id={panelId}
          className="notif-panel"
          role="dialog"
          aria-label={t('title')}
          data-state={closing ? 'closed' : 'open'}
          inert={closing || undefined}
        >
          <NotificationsContent onOpened={() => setOpen(false)} />
          {/* `/notifications` sahifasiga yagona yo'l (menyu punkti yo'q, router.tsx). */}
          <footer className="notif-panel__footer">
            <Link to="/notifications" className="notif-panel__all" onClick={() => setOpen(false)}>
              {t('viewAll')}
            </Link>
          </footer>
        </div>
      )}
      <PushPrompt />
    </div>
  );
}

export default NotificationsPanel;
