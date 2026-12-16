import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPage } from './StatusPage';

/** F.7.3 / F.8.1: «Ruxsat yo'q». Guard'lar URL'ni o'zgartirmasdan shu sahifani chizadi. */
export function ForbiddenPage(): ReactNode {
  const { t } = useTranslation('shell');
  return (
    <StatusPage
      icon="lock"
      titleId="forbidden-title"
      title={t('forbidden.title')}
      text={t('forbidden.text')}
    />
  );
}
