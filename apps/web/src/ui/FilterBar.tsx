/**
 * Filtr qatori (dizayn tizimi §4.8) — BITTA naqsh: kartasiz, sahifa fonida bitta qator. Tartib:
 * qidiruv (`search`, ichida lupa) → selectlar va chiplar (`children`) → o'ngda «Tozalash» (faqat filtr
 * qo'llanganda: `activeCount > 0`). Yorliq («Filtr», «Holati:») va ajratgichlar yo'q (F.1.5).
 * Telefonda (≤680): qidiruv to'liq kenglikda + o'ngda «Filtr» tugmasi (qo'llanganlar soni bilan);
 * selectlar va chiplar pastki varaqda (`Dialog`, telefonda bottom sheet). Holat chaqiruvchida —
 * varaqdagi o'zgarish darhol qo'llanadi.
 */
import './blocks.css';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '@/lib/useIsMobile';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Icon } from './icons';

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
  /** Qo'llangan filtrlar soni: > 0 bo'lsa «Tozalash» ko'rinadi (telefonda — «Filtr» tugmasida son). */
  activeCount?: number;
  /** O'ng chekkada xira jami («12 ta · 1 250 000 so'm»); telefonda qator ostida. */
  summary?: ReactNode;
  className?: string;
};

export function FilterBar({
  label,
  search,
  children,
  onClear,
  clearLabel,
  activeCount = 0,
  summary,
  className,
}: FilterBarProps) {
  const { t } = useTranslation('common');
  const isMobile = useIsMobile();
  const [sheet, setSheet] = useState(false);
  const hasFilters = children !== undefined && children !== null && children !== false;
  const collapsed = isMobile && hasFilters;
  const clear = onClear && activeCount > 0 && (
    <Button variant="ghost" size="sm" className="ui-filter-bar__clear" onClick={onClear}>
      {clearLabel}
    </Button>
  );
  return (
    <div
      role="search"
      aria-label={label}
      className={className ? `ui-filter-bar ${className}` : 'ui-filter-bar'}
      data-collapsed={collapsed ? '' : undefined}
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
      {collapsed ? (
        <>
          <Button
            className="ui-filter-bar__toggle"
            aria-haspopup="dialog"
            aria-expanded={sheet}
            onClick={() => setSheet(true)}
          >
            <Icon name="filter" />
            {t('filter')}
            {activeCount > 0 && (
              <>
                {' '}
                <span className="ui-filter-bar__count">{activeCount}</span>
              </>
            )}
          </Button>
          <Dialog
            open={sheet}
            onClose={() => setSheet(false)}
            title={t('filter')}
            size="sm"
            footer={
              <>
                {clear}
                <Button variant="primary" onClick={() => setSheet(false)}>
                  {t('done')}
                </Button>
              </>
            }
          >
            <div className="ui-filter-bar__sheet">{children}</div>
          </Dialog>
        </>
      ) : (
        <>
          {children}
          {clear}
        </>
      )}
      {summary != null && summary !== false && (
        <span className="ui-filter-bar__summary" aria-live="polite">
          {summary}
        </span>
      )}
    </div>
  );
}
