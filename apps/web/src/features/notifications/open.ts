// «Ochish» (manba 3.5): o'qildi + kerak bo'lsa segment almashadi + tegishli sahifaga o'tish.
import { useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useSegmentSwitch } from '@/app/segmentStore';
import { useMarkNotificationRead } from './queries';
import { notificationLink } from './registry';
import type { NotificationItem } from './types';

type Opener = (n: NotificationItem) => void;

/** React tashqarisidan (ekran bildirishnomasi bosilganda) chaqirish uchun — panel ro'yxatdan o'tkazadi. */
let opener: Opener | null = null;

export function openNotification(n: NotificationItem): void {
  opener?.(n);
}

/**
 * 3.16.5: segment filtri yo'q — admin ikkala segment bildirishnomasini ko'radi; qatordagi `segment`
 * boshqa bo'lsa «Ochish» da segment almashtiriladi (faqat almashtira oladigan xodimda).
 */
export function useOpenNotification(): Opener {
  const navigate = useNavigate();
  const { canSwitch, segment, setSegment } = useSegmentSwitch();
  const markRead = useMarkNotificationRead();
  const { mutate } = markRead;

  return useCallback(
    (n: NotificationItem) => {
      if (!n.isRead) mutate(n);
      if (n.segment && n.segment !== segment && canSwitch) setSegment(n.segment);
      const link = notificationLink(n);
      if (link) void navigate(link);
    },
    [mutate, segment, canSwitch, setSegment, navigate],
  );
}

/** Panel (doim TopBar'da) global ochuvchini ro'yxatdan o'tkazadi. */
export function useRegisterNotificationOpener(open: Opener): void {
  useEffect(() => {
    opener = open;
    return () => {
      if (opener === open) opener = null;
    };
  }, [open]);
}

export function resetForTests(): void {
  opener = null;
}
