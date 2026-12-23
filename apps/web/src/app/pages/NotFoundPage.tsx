import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { StatusPage } from './StatusPage';

/** F.8.1 `*`: «Topilmadi». */
export function NotFoundPage(): ReactNode {
  const { t } = useTranslation('shell');
  return (
    <StatusPage
      icon="search"
      titleId="not-found-title"
      title={t('notFound.title')}
      text={t('notFound.text')}
    >
      <Link to="/" className="ui-button" data-variant="primary">
        {t('notFound.home')}
      </Link>
    </StatusPage>
  );
}
