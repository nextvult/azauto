import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useHomePath } from '@/app/router';
import { useStatusTitleOverride } from '@/app/useDocumentMeta';
import { Button } from '@/ui';
import { StatusPage } from './StatusPage';

/**
 * F.7.3 / F.8.1: «Ruxsat yo'q». Guard'lar URL'ni o'zgartirmasdan shu sahifani chizadi.
 * D-08: yuqori panel sarlavhasi va brauzer tabi yopiq sahifa nomini emas, «Ruxsat yo'q» ni ko'rsatadi;
 * qaytish yo'li bor — «Bosh sahifaga» (xodimga ochiq birinchi sahifa) va tarix bo'lsa «Orqaga».
 */
export function ForbiddenPage(): ReactNode {
  const { t } = useTranslation('shell');
  const home = useHomePath();
  const navigate = useNavigate();
  const title = t('forbidden.title');
  useStatusTitleOverride(title);
  // Ilova ichidan kelingan bo'lsa (React Router `history.state.idx` > 0) — orqaga qaytish mumkin.
  const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  return (
    <StatusPage icon="lock" titleId="forbidden-title" title={title} text={t('forbidden.text')}>
      <div className="status-page__actions">
        <Link to={home} className="ui-button" data-variant="primary">
          {t('notFound.home')}
        </Link>
        {idx > 0 && (
          <Button variant="secondary" onClick={() => void navigate(-1)}>
            {t('forbidden.back')}
          </Button>
        )}
      </div>
    </StatusPage>
  );
}
