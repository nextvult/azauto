/** Jadval (F.1.2): oddiy semantik `<table>`. Katta ro'yxatlar virtualizatsiya bilan feature'da (F.14.2). */
import { useEffect, useRef, useState, type ReactNode, type TableHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';

export type TableColumn<T> = {
  key: string;
  /** Tarjima qilingan sarlavha. */
  header: ReactNode;
  cell: (row: T) => ReactNode;
};

export type TableProps<T> = Omit<TableHTMLAttributes<HTMLTableElement>, 'children'> & {
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** Jadval nomi (ekran o'qish moslamasi uchun, `<caption>`). */
  caption?: ReactNode;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
};

export function Table<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
  onRowClick,
  ...rest
}: TableProps<T>) {
  const { t } = useTranslation('common');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  // Tor ekranda keng jadval o'ram ichida aylanadi; faqat toshganda klaviatura bilan
  // aylantirish uchun fokuslanadigan nomli hudud bo'ladi.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => setOverflowing(el.scrollWidth > el.clientWidth + 1);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  const scrollLabel =
    rest['aria-label'] ?? (typeof caption === 'string' ? caption : undefined) ?? t('table');
  return (
    <div
      ref={scrollRef}
      className="ui-table-scroll"
      {...(overflowing ? { role: 'region', 'aria-label': scrollLabel, tabIndex: 0 } : {})}
    >
      <table {...rest} className="ui-table">
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && empty ? (
            <tr>
              <td colSpan={columns.length}>{empty}</td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr
                key={rowKey(row)}
                data-clickable={onRowClick ? true : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key}>{c.cell(row)}</td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
