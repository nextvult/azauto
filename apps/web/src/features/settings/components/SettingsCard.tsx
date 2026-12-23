import type { ReactNode } from 'react';
import { SettingsIcon, type SettingsIconName } from '../icons';

/**
 * Sozlama bo'limi ichidagi kartochka (maket `.card`: sarlavha + izoh + tana). `<section>` nomi —
 * sarlavhasi (`aria-labelledby`). Tana: `grid` — forma maydonlari ikki ustunda (telefonda bitta),
 * `flush` — ichki qatorlar/jadval chetigacha.
 */
export function SettingsCard({
  id,
  icon,
  title,
  hint,
  actions,
  body = 'grid',
  children,
}: {
  id: string;
  /** Sarlavha ikonkasi (maket .card-sarlavha .ico). */
  icon?: SettingsIconName;
  title: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  body?: 'grid' | 'flush';
  children: ReactNode;
}) {
  return (
    <section className="settings-card" aria-labelledby={id}>
      <header className="settings-card__head">
        <div className="settings-card__heading">
          <h2 id={id} className="settings-card__title">
            {icon && <SettingsIcon name={icon} />}
            {title}
          </h2>
          {hint && <p className="settings-card__hint">{hint}</p>}
        </div>
        {actions && <div className="settings-card__actions">{actions}</div>}
      </header>
      <div
        className={body === 'grid' ? 'settings-card__body settings-grid' : 'settings-card__body'}
      >
        {children}
      </div>
    </section>
  );
}
