import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** F.7.3 / F.8.1: «Ruxsat yo'q». Guard'lar URL'ni o'zgartirmasdan shu sahifani chizadi. */
export function ForbiddenPage(): ReactNode {
  const { t } = useTranslation('shell');
  return (
    <section className="page-message" aria-labelledby="forbidden-title">
      <h2 id="forbidden-title">{t('forbidden.title')}</h2>
      <p>{t('forbidden.text')}</p>
    </section>
  );
}
