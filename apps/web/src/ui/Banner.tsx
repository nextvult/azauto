import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './icons';

export type BannerTone = 'info' | 'warning' | 'danger';

export type BannerProps = {
  tone: BannerTone;
  /** Standart: `danger` → `alert`, qolganlari → `status` (F.10). */
  role?: 'status' | 'alert';
  /** Berilsa — yopish tugmasi (yopib bo'lmaydigan banner uchun bermang). */
  onClose?: () => void;
  action?: { label: string; onClick: () => void };
  children: ReactNode;
};

export function Banner({ tone, role, onClose, action, children }: BannerProps) {
  const { t } = useTranslation('common');
  return (
    <div
      className="ui-banner"
      data-tone={tone}
      role={role ?? (tone === 'danger' ? 'alert' : 'status')}
    >
      <Icon name={tone === 'danger' ? 'warning' : tone} className="ui-banner-icon" />
      <div className="ui-banner-text">{children}</div>
      {action && (
        <button type="button" className="ui-button" data-size="sm" onClick={action.onClick}>
          {action.label}
        </button>
      )}
      {onClose && (
        <button type="button" className="ui-icon-button" aria-label={t('close')} onClick={onClose}>
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}
