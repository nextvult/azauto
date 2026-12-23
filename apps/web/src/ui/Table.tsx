/** Jadval (F.1.2): oddiy semantik `<table>`. Katta ro'yxatlar virtualizatsiya bilan feature'da (F.14.2). */
import { useEffect, useRef, useState, type ReactNode, type TableHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';

export type TableColumn<T> = {
  key: string;
  /** Tarjima qilingan sarlavha. */
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Tekislash: raqam/summa/sana ustunlari — `end` (o'ngda, `tabular-nums`). */
  align?: 'start' | 'center' | 'end';
};

export type TableProps<T> = Omit<TableHTMLAttributes<HTMLTableElement>, 'children'> & {
  columns: readonly TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** Jadval nomi (ekran o'qish moslamasi uchun, `<caption>`). */
  caption?: ReactNode;
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
  /** Qator balandligi: standart 40 px, `compact` — 36 px. */
  density?: 'default' | 'compact';
};

export function Table<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
  onRowClick,
  density,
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
      <table
        {...rest}
        className="ui-table"
        data-density={density === 'compact' ? 'compact' : undefined}
      >
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" data-align={alignAttr(c.align)}>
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
                  <td key={c.key} data-align={alignAttr(c.align)}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function alignAttr(align: 'start' | 'center' | 'end' | undefined) {
  return align && align !== 'start' ? align : undefined;
}
