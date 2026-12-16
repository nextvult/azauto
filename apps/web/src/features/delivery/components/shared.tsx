import type { ReactNode } from 'react';
import { DlIcon, type DlIconName } from '../icons';
import type { Period } from '../types';

/** Bo'lim (maket `.bolim`): sarlavha qatori + tana + ixtiyoriy oyoq. */
export function Section({
  icon,
  title,
  count,
  badge,
  hint,
  actions,
  children,
  footer,
  className,
}: {
  icon: DlIconName;
  title: ReactNode;
  count?: ReactNode;
  /** Sarlavha yonidagi tayyor belgi (masalan nuqtali badge). */
  badge?: ReactNode;
  hint?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <section className={className ? `dl-section ${className}` : 'dl-section'}>
      <div className="dl-section__head">
        <span className="dl-section__icon">
          <DlIcon name={icon} />
        </span>
        <div className="dl-section__name">
          <h3>
            {title}
            {count !== undefined && <span className="ui-badge">{count}</span>}
            {badge}
          </h3>
          {hint && <div className="dl-section__hint">{hint}</div>}
        </div>
        {actions && <div className="dl-section__actions">{actions}</div>}
      </div>
      {children}
      {footer && <div className="dl-section__foot">{footer}</div>}
    </section>
  );
}

/** Ko'rsatkich kartasi (maket `.stat`). */
export function Stat({
  icon,
  label,
  value,
  unit,
  sub,
}: {
  icon: DlIconName;
  label: string;
  value: ReactNode;
  unit: string;
  sub: ReactNode;
}) {
  return (
    <div className="dl-stat">
      <div className="dl-stat__name">
        <span className="dl-stat__icon">
          <DlIcon name={icon} />
        </span>
        {label}
      </div>
      <div className="dl-stat__value">
        {value} <small>{unit}</small>
      </div>
      <div className="dl-stat__sub">{sub}</div>
    </div>
  );
}

/** Kichik segment (maket `.segment.segment-sm`): davr tanlash. */
export function PeriodSwitch({
  value,
  onChange,
  label,
  labels,
}: {
  value: Period;
  onChange: (p: Period) => void;
  label: string;
  labels: Record<Period, string>;
}) {
  return (
    <div className="dl-segment" role="group" aria-label={label}>
      {(['today', 'week', 'month'] as const).map((p) => (
        <button key={p} type="button" aria-pressed={value === p} onClick={() => onChange(p)}>
          {labels[p]}
        </button>
      ))}
    </div>
  );
}

/** Holat chiplari (maket `.chip`): bittasi tanlangan. */
export function Chips<V extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly { value: V; label: string; count?: number }[];
  value: V;
  onChange: (v: V) => void;
  label: string;
}) {
  return (
    <div className="dl-chips" role="group" aria-label={label}>
      {items.map((c) => (
        <button
          key={c.value}
          type="button"
          className="dl-chip"
          aria-pressed={value === c.value}
          onClick={() => onChange(c.value)}
        >
          {c.label}
          {c.count !== undefined && <span className="dl-chip__count">{c.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Avatar({
  initials,
  size,
  presence,
}: {
  initials: string;
  size: 'sm' | 'lg';
  presence?: 'online' | 'busy';
}) {
  return (
    <span className="dl-av" data-size={size} data-presence={presence} aria-hidden="true">
      {initials}
    </span>
  );
}

/** Forma ichidagi bo'lim sarlavhasi (maket `.ku-forma-bolim`). */
export function FormSection({ icon, children }: { icon: DlIconName; children: ReactNode }) {
  return (
    <div className="dl-form-section">
      <DlIcon name={icon} />
      {children}
    </div>
  );
}
