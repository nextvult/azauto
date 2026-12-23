import type { ReactNode } from 'react';
import { Ico, type StaffIconName } from '../icons';
import { initials } from '../initials';

// Maket `.bolim`, `.stat`, `.avatar`, `.chip`. `ui/` da umumiy o'ram hali yo'q (ui-sorovlar: N4/N5).

type SectionProps = {
  icon: StaffIconName;
  title: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
};
export function Section({ icon, title, hint, actions, footer, children, className }: SectionProps) {
  return (
    <section className={`st-sec${className ? ` ${className}` : ''}`}>
      <div className="st-sec__head">
        <span className="st-sec__icon">
          <Ico name={icon} />
        </span>
        <div className="st-sec__name">
          <h3>{title}</h3>
          {hint && <p>{hint}</p>}
        </div>
        {actions && <div className="st-sec__actions">{actions}</div>}
      </div>
      {children}
      {footer && <div className="st-sec__foot">{footer}</div>}
    </section>
  );
}

type StatProps = {
  icon: StaffIconName;
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  foot?: ReactNode;
  danger?: boolean;
};
export function Stat({ icon, label, value, unit, foot, danger }: StatProps) {
  return (
    <div className="st-stat">
      <div className="st-stat__name">
        <span className="st-stat__icon">
          <Ico name={icon} />
        </span>
        {label}
      </div>
      <div className="st-stat__value" data-danger={danger || undefined}>
        {value}
        {unit && <small>{unit}</small>}
      </div>
      {foot && <div className="st-stat__foot">{foot}</div>}
    </div>
  );
}

export function Avatar({ name, size }: { name: string; size?: 'sm' | 'lg' }) {
  return (
    <span className="st-avatar" data-size={size} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

type ChipProps = { pressed: boolean; count: number; onClick: () => void; children: ReactNode };
export function Chip({ pressed, count, onClick, children }: ChipProps) {
  return (
    <button type="button" className="st-chip" aria-pressed={pressed} onClick={onClick}>
      {children} <span className="st-chip__count">{count}</span>
    </button>
  );
}

/** Maket `.legend-band`: rangli kvadrat + nom. `tone` — `staff.css` dagi rang. */
export function LegendItem({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span className="st-legend__item">
      <span className="st-legend__swatch" data-tone={tone} />
      {children}
    </span>
  );
}
