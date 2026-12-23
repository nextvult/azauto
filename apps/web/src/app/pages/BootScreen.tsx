import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Spinner } from '@/ui';

/**
 * Butun ekran yuklanish ko'rsatkichi: boot paytida (F.4.2) va router birinchi sahifa chunk'ini
 * yuklayotganda (`hydrateFallbackElement`) — ikkalasi bir joyda, oraliqda bo'sh kadr yo'q.
 */
export function BootScreen(): ReactNode {
  const { t } = useTranslation('common');
  return (
    <div className="boot-screen">
      <Spinner label={t('loading')} />
    </div>
  );
}
