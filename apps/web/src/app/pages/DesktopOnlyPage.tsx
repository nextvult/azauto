import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPage } from './StatusPage';

/** F.14.4: `desktopOnly` bo'lim telefonda havola orqali ochilganda. */
export function DesktopOnlyPage(): ReactNode {
  const { t } = useTranslation('shell');
  return <StatusPage icon="monitor" titleId="desktop-only-title" title={t('desktopOnly.title')} />;
}
