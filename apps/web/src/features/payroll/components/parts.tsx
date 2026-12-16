import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { initials } from '../format';
import { Ico, type PayrollIconName } from '../icons';
import type { PayRole } from '../types';

// Sahifa qismlari (maket `.bolim`, `.stat`, `.avatar`, `.chip`). `ui/` da umumiy o'ram hali yo'q
// (ui-sorovlar: N4/N5) — shu feature ichida.

type SectionProps = {
  icon: PayrollIconName;
  title: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
  iconTone?: 'success';
};
export function Section({
  icon,
  title,
  hint,
  actions,
  footer,
  children,
  className,
  iconTone,
}: SectionProps) {
  return (
    <section className={`pr-sec${className ? ` ${className}` : ''}`}>
      <div className="pr-sec__head">
        <span className="pr-sec__icon" data-tone={iconTone}>
          <Ico name={icon} />
        </span>
        <div className="pr-sec__name">
          <h3>{title}</h3>
          {hint && <p>{hint}</p>}
        </div>
        {actions && <div className="pr-sec__actions">{actions}</div>}
      </div>
      {children}
      {footer && <div className="pr-sec__foot">{footer}</div>}
    </section>
  );
}

type StatProps = {
  icon: PayrollIconName;
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  foot?: ReactNode;
  negative?: boolean;
  className?: string;
};
export function Stat({ icon, label, value, unit, foot, negative, className }: StatProps) {
  return (
    <div className={`pr-stat${className ? ` ${className}` : ''}`}>
      <div className="pr-stat__name">
        <span className="pr-stat__icon">
          <Ico name={icon} />
        </span>
        {label}
      </div>
      <div className="pr-stat__value" data-negative={negative || undefined}>
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {foot && <div className="pr-stat__foot">{foot}</div>}
    </div>
  );
}

export function Avatar({ name, size }: { name: string; size?: 'sm' | 'lg' }) {
  return (
    <span className="pr-avatar" data-size={size} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function Person({ name, role }: { name: string; role: PayRole }) {
  const { t } = useTranslation('payroll');
  return (
    <span className="pr-person">
      <Avatar name={name} size="sm" />
      <span className="pr-person__text">
        <span className="pr-person__name">{name}</span>
        <span className="pr-sub">{t(`roles.${role}`)}</span>
      </span>
    </span>
  );
}

type ChipProps = { pressed: boolean; count: number; onClick: () => void; children: ReactNode };
export function Chip({ pressed, count, onClick, children }: ChipProps) {
  return (
    <button type="button" className="pr-chip" aria-pressed={pressed} onClick={onClick}>
      {children} <span className="pr-chip__count">{count}</span>
    </button>
  );
}

export function FilterPanel({ children }: { children: ReactNode }) {
  const { t } = useTranslation('payroll');
  return (
    <div className="pr-filter">
      <span className="pr-filter__label">
        <Ico name="filter" />
        {t('filter')}
      </span>
      {children}
    </div>
  );
}

/** Maket `.yordam`: ikonka + izoh. */
export function Hint({ icon, children }: { icon: PayrollIconName; children: ReactNode }) {
  return (
    <p className="pr-hint">
      <Ico name={icon} />
      <span>{children}</span>
    </p>
  );
}

/** Bo'sh joy: «—» (maket `.faint`). */
export const Dash = () => <span className="pr-faint">—</span>;
