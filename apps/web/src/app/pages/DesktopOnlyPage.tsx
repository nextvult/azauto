import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** F.14.4: `desktopOnly` bo'lim telefonda havola orqali ochilganda. */
export function DesktopOnlyPage(): ReactNode {
  const { t } = useTranslation('shell');
  return (
    <section className="page-message" aria-labelledby="desktop-only-title">
      <h2 id="desktop-only-title">{t('desktopOnly.title')}</h2>
    </section>
  );
}
