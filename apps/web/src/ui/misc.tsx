import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './icons';

export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="ui-visually-hidden">{children}</span>;
}

export type BadgeProps = {
  children: ReactNode;
  /** `attention` — maket `.badge-accent` (qizil diqqat tusi: «4 tasi olinmagan», «Jarima»). */
  /** `primary` — maket `.badge-primary` (brend och foni, brend matni). */
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'attention' | 'primary';
  /** Oldida 6 px nuqta (`currentColor`, maket `.badge-nuqta`) — holat belgilari. */
  dot?: boolean;
  /** `outline` — shaffof fon, ingichka chegara (maket `.badge-chiziq`). */
  variant?: 'solid' | 'outline';
  /** Faqat son bo'lsa ma'nosi (masalan «3 ta o'qilmagan») — tarjima qilingan. */
  label?: string;
};
export function Badge({ children, tone = 'neutral', variant, label, dot }: BadgeProps) {
  return (
    <span
      className="ui-badge"
      data-tone={tone}
      data-variant={variant === 'outline' ? 'outline' : undefined}
      data-dot={dot ? '' : undefined}
      aria-label={label}
    >
      {children}
    </span>
  );
}

export type PageHeaderProps = {
  /** Ikonka (bezak; plitkada 21 px, `--color-accent-text`). */
  icon?: ReactNode;
  /** Tarjima qilingan sahifa nomi (`h2`: sahifaning `h1` i TopBar'da). */
  title: ReactNode;
  /** Bir qatorli izoh. */
  description?: ReactNode;
  /** O'ngdagi amallar (tugmalar). */
  actions?: ReactNode;
};
/** Sahifa boshi (maket `.sahifa-bosh`): ikonka plitkasi, nom, izoh | amallar. */
export function PageHeader({ icon, title, description, actions }: PageHeaderProps) {
  return (
    <header className="ui-page-header">
      {icon && (
        <span className="ui-page-header__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <div className="ui-page-header__text">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="ui-page-header__actions">{actions}</div>}
    </header>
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
