import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/ui';
import { IconBell } from '../components/icons';
import { NotificationsContent } from '../components/NotificationsPanel';

/**
 * `/notifications` (F.8.2): asosiy kirish — yuqori paneldagi qo'ng'iroq oynasi; bu sahifa to'g'ridan
 * to'g'ri havola va telefonda to'liq ekran uchun (o'sha ro'yxat). Tepada maket `.sahifa-bosh`
 * (h1 yuqori panelda), ostida panel bilan bir xil karta.
 */
export default function NotificationsPage(): ReactNode {
  const { t } = useTranslation('notifications');
  return (
    <div className="notif-page-wrap">
      <PageHeader icon={<IconBell />} title={t('title')} description={t('pageHint')} />
      <section className="notif-page" aria-label={t('title')}>
        <NotificationsContent hideTitle />
      </section>
    </div>
  );
}
