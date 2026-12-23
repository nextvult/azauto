import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NotificationsContent } from '../components/NotificationsPanel';

/**
 * `/notifications` (F.8.2): asosiy kirish — yuqori paneldagi qo'ng'iroq oynasi; bu sahifa to'g'ridan
 * to'g'ri havola va telefonda to'liq ekran uchun (o'sha ro'yxat). Sahifa nomi yuqori panelda (F.1.5).
 */
export default function NotificationsPage(): ReactNode {
  const { t } = useTranslation('notifications');
  return (
    <div className="notif-page-wrap">
      <section className="notif-page" aria-label={t('title')}>
        <NotificationsContent hideTitle />
      </section>
    </div>
  );
}
