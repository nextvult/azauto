import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './icons';

export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="ui-visually-hidden">{children}</span>;
}

export type BadgeProps = {
  children: ReactNode;
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  /** Faqat son bo'lsa ma'nosi (masalan «3 ta o'qilmagan») — tarjima qilingan. */
  label?: string;
};
export function Badge({ children, tone = 'neutral', label }: BadgeProps) {
  return (
    <span className="ui-badge" data-tone={tone} aria-label={label}>
      {children}
    </span>
  );
}

export type EmptyStateProps = {
  /** Tarjima qilingan matn; berilmasa `common:empty`. */
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
};
export function EmptyState({ title, description, action }: EmptyStateProps) {
  const { t } = useTranslation('common');
  return (
    <div className="ui-empty" role="status">
      <Icon name="inbox" className="ui-empty-icon" />
      <p className="ui-empty-title">{title ?? t('empty')}</p>
      {description && <p className="ui-empty-description">{description}</p>}
      {action}
    </div>
  );
}

export type ErrorStateProps = {
  /** Tarjima qilingan xato matni; berilmasa `common:error.title`. */
  message?: ReactNode;
  /** A.5.5 / F.4.7: qo'llab-quvvatlashga aytish uchun. */
  requestId?: string | undefined;
  onRetry?: () => void;
};
export function ErrorState({ message, requestId, onRetry }: ErrorStateProps) {
  const { t } = useTranslation('common');
  return (
    <div className="ui-error" role="alert">
      <Icon name="danger" className="ui-error-icon" />
      <p className="ui-error-message">{message ?? t('error.title')}</p>
      {requestId && <p className="ui-error-request">{t('error.requestId', { requestId })}</p>}
      {onRetry && (
        <button type="button" className="ui-button" onClick={onRetry}>
          {t('retry')}
        </button>
      )}
    </div>
  );
}
