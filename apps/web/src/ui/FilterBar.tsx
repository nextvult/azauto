/**
 * Filtr qatori (dizayn tizimi §4.8) — BITTA naqsh: kartasiz, sahifa fonida bitta qator. Tartib:
 * qidiruv (`search`, ichida lupa) → selectlar va chiplar (`children`) → o'ngda «Tozalash» (faqat filtr
 * qo'llanganda: `activeCount > 0`). Yorliq («Filtr», «Holati:») va ajratgichlar yo'q (F.1.5).
 * Telefondagi pastki drawer — B4 bosqichida.
 */
import './blocks.css';
import type { ReactNode } from 'react';
import { Button } from './Button';

type ClearProps =
  | { onClear?: undefined; clearLabel?: undefined }
  | {
      /** Hamma filtrni tozalash. */
      onClear: () => void;
      /** «Tozalash» tugmasi matni (tarjima qilingan). */
      clearLabel: string;
    };

export type FilterBarProps = ClearProps & {
  /** Hudud nomi (`role="search"`, tarjima qilingan). */
  label: string;
  /** Qidiruv maydoni (`Input`); lupa ikonkasi ichida chapda chiziladi. */
  search?: ReactNode;
  /** Selectlar, chiplar, sana oralig'i. */
  children?: ReactNode;
  /** Qo'llangan filtrlar soni: > 0 bo'lsa «Tozalash» ko'rinadi. */
  activeCount?: number;
  className?: string;
};

export function FilterBar({
  label,
  search,
  children,
  onClear,
  clearLabel,
  activeCount = 0,
  className,
}: FilterBarProps) {
  return (
    <div
      role="search"
      aria-label={label}
      className={className ? `ui-filter-bar ${className}` : 'ui-filter-bar'}
    >
      {search !== undefined && (
        <div className="ui-filter-bar__search">
          <svg
            className="ui-icon ui-filter-bar__search-icon"
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <circle cx="11" cy="11" r="6.5" />
            <path d="M20 20l-4.2-4.2" />
          </svg>
          {search}
        </div>
      )}
      {children}
      {onClear && activeCount > 0 && (
        <Button variant="ghost" size="sm" className="ui-filter-bar__clear" onClick={onClear}>
          {clearLabel}
        </Button>
      )}
    </div>
  );
}
