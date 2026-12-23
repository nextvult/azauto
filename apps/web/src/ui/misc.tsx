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
  /** Sahifa amallari (tugmalar), tablar bilan bir qatorda o'ngda. */
  actions?: ReactNode;
  /** Chapdagi tablar yoki filtr (masalan `PageTabs`). */
  children?: ReactNode;
  /**
   * Telefonda `actions` ichidagi `variant="primary"` tugma suzuvchi tugmaga (FAB, o'ng pastda, 56 px,
   * ikonka; nomi — tugma matni, ekran o'qish moslamasi uchun) aylanadi. `false` — aylanmaydi.
   */
  fab?: boolean;
};
/**
 * Sahifa tepasidagi amallar qatori (tz/12 F.1.5): sahifa nomi faqat TopBar'da,
 * shuning uchun bu yerda sarlavha, ikonka va tavsif yo'q. Bo'sh bo'lsa chizilmaydi.
 */
export function PageHeader({ actions, children, fab = true }: PageHeaderProps) {
  if (!actions && !children) return null;
  return (
    <div className="ui-page-header" data-fab={fab ? undefined : 'off'}>
      {children && <div className="ui-page-header__start">{children}</div>}
      {actions && <div className="ui-page-header__actions">{actions}</div>}
    </div>
  );
}

export type EmptyStateProps = {
  /** Tarjima qilingan matn; berilmasa `common:empty`. */
  title?: ReactNode;
  action?: ReactNode;
  /** `inline` (standart) — ro'yxat/jadval/panel ichida bitta xira satr, ikonkasiz;
   *  `page` — butun sahifa bo'sh: ikonka + satr (dizayn tizimi §4.21). */
  size?: 'inline' | 'page';
};
export function EmptyState({ title, action, size }: EmptyStateProps) {
  const { t } = useTranslation('common');
  return (
    <div className="ui-empty" role="status" data-size={size === 'page' ? 'page' : undefined}>
      <Icon name="inbox" className="ui-empty-icon" />
      <p className="ui-empty-title">{title ?? t('empty')}</p>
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
