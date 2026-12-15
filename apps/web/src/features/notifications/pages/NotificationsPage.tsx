import type { ReactNode } from 'react';
import { NotificationsContent } from '../components/NotificationsPanel';

/**
 * `/notifications` (F.8.2): asosiy kirish — yuqori paneldagi qo'ng'iroq oynasi; bu sahifa to'g'ridan
 * to'g'ri havola va telefonda to'liq ekran uchun (o'sha ro'yxat).
 */
export default function NotificationsPage(): ReactNode {
  return (
    <section className="notif-page">
      <NotificationsContent hideTitle />
    </section>
  );
}
