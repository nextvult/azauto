/**
 * Sahifa qurilish bloklari (maket): `Section` (.bolim), `StatCard` (.stat), `Chip` (.chip).
 * Feature'lar o'z CSS'ida takrorlamasin (F.16.15). Matnlar — tarjima qilingan `ReactNode`.
 */
import './layout.css';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type SectionProps = {
  /** Sarlavha oldidagi ikonka (30 px kvadratcha, neytral). */
  icon?: ReactNode;
  /** `h3` (sahifa nomi — faqat TopBar'da `h1`, F.1.5). Yonida `Badge` bo'lishi mumkin. */
  title?: ReactNode;
  /** Sarlavha ostidagi izoh (12.5 px). */
  hint?: ReactNode;
  /** O'ngdagi amallar (tugmalar, filtr). */
  actions?: ReactNode;
  /** Pastki qator (kulrang fon). */
  footer?: ReactNode;
  /** Tana ichki chetisiz (jadval, ro'yxat). */
  flush?: boolean;
  children?: ReactNode;
  className?: string;
  /** `aria-labelledby` uchun — sarlavha `id` si. */
  titleId?: string;
};

/** Nomlangan blok (maket `.bolim`: bosh 56 px / tana 16 px / oyoq). */
export function Section({
  icon,
  title,
  hint,
  actions,
  footer,
  flush,
  children,
  className,
  titleId,
}: SectionProps) {
  const hasHead = icon !== undefined || title !== undefined || actions !== undefined;
  return (
    <section
      className={className ? `ui-section ${className}` : 'ui-section'}
      aria-labelledby={title !== undefined ? titleId : undefined}
    >
      {hasHead && (
        <header className="ui-section__head">
          {icon && (
            <span className="ui-section__icon" aria-hidden="true">
              {icon}
            </span>
          )}
          {(title !== undefined || hint !== undefined) && (
            <div className="ui-section__name">
              {title !== undefined && <h3 id={titleId}>{title}</h3>}
              {hint !== undefined && <p className="ui-section__hint">{hint}</p>}
            </div>
          )}
          {actions && <div className="ui-section__actions">{actions}</div>}
        </header>
      )}
      {children !== undefined && (
        <div className="ui-section__body" data-flush={flush ? '' : undefined}>
          {children}
        </div>
      )}
      {footer && <footer className="ui-section__foot">{footer}</footer>}
    </section>
  );
}

export type StatCardProps = {
  icon?: ReactNode;
  label: ReactNode;
  value: ReactNode;
  /** Qiymat yonidagi birlik («so'm»). */
  unit?: ReactNode;
  /** Ostidagi izoh / delta / badge. */
  footer?: ReactNode;
  /** Qiymat rangi: `attention` — muammo soni (maket `.stat-qiymat.text-accent`). */
  tone?: 'attention';
  /** Qo'shimcha (sparkline, progress) — oxirida. */
  children?: ReactNode;
  className?: string;
};

/** Ko'rsatkich plitkasi (maket `.stat`). Bosiladigan bo'lsa — tashqaridan `Link` bilan o'rang. */
export function StatCard({
  icon,
  label,
  value,
  unit,
  footer,
  tone,
  children,
  className,
}: StatCardProps) {
  return (
    <div className={className ? `ui-stat ${className}` : 'ui-stat'}>
      <div className="ui-stat__label">
        {icon && (
          <span className="ui-stat__icon" aria-hidden="true">
            {icon}
          </span>
        )}
        {label}
      </div>
      <div className="ui-stat__value" data-tone={tone}>
        {value}
        {unit !== undefined && <small> {unit}</small>}
      </div>
      {footer !== undefined && <div className="ui-stat__foot">{footer}</div>}
      {children}
    </div>
  );
}

export type ChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  /** Tanlangan (`aria-pressed`, maket `.chip.faol`). */
  pressed?: boolean;
  /** Yonidagi son (maket `.chip-son`). */
  count?: ReactNode;
};

/** Filtr tugmachasi (maket `.chip`, 28 px kapsula). Guruh — `<div className="ui-chips">`. */
export function Chip({ pressed, count, children, className, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      className={className ? `ui-chip ${className}` : 'ui-chip'}
      aria-pressed={pressed}
      {...rest}
    >
      {children}
      {count !== undefined && <span className="ui-chip__count">{count}</span>}
    </button>
  );
}
