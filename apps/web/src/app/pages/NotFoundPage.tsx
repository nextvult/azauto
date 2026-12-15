import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

/** F.8.1 `*`: «Topilmadi». */
export function NotFoundPage(): ReactNode {
  const { t } = useTranslation('shell');
  return (
    <section className="page-message" aria-labelledby="not-found-title">
      <h2 id="not-found-title">{t('notFound.title')}</h2>
      <p>{t('notFound.text')}</p>
      <Link to="/">{t('notFound.home')}</Link>
    </section>
  );
}
