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
  /** Telefondagi kartochka-qatorda (`mobile="cards"`) asosiy, qalin ustun. Berilmasa — birinchi ustun. */
  primary?: boolean;
  /** Telefonda (`mobile="cards"`) ko'rsatilmaydi: ikkinchi darajali ustun, katakcha va h.k. */
  hideOnMobile?: boolean;
};

/** `TableColumn` ning qisqa nomi. */
export type ColumnDef<T> = TableColumn<T>;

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
  /**
   * Telefonda (≤680) ko'rinish: standart — jadval o'z o'ramida gorizontal aylanadi; `cards` — har qator
   * kartochka-qator (ListRow uslubi): asosiy ustun qalin, `align="end"` ustunlar (summa, holat) o'ngda,
   * qolganlari ostida kichik kulrang qator. Sarlavha qatori yashiriladi, jadval o'ngga kesilmaydi.
   */
  mobile?: 'scroll' | 'cards';
};

export function Table<T>({
  columns,
  rows,
  rowKey,
  caption,
  empty,
  onRowClick,
  density,
  mobile,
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
  const cards = mobile === 'cards';
  const primaryKey = cards ? (columns.find((c) => c.primary) ?? columns[0])?.key : undefined;
  // Kartochka-qatordagi o'rni (CSS `mobile.css`): asosiy | o'ngda (summa/holat) | ostidagi meta qator.
  const cardRole = (c: TableColumn<T>) =>
    !cards ? undefined : c.key === primaryKey ? 'primary' : c.align === 'end' ? 'end' : 'meta';
  const scrollLabel =
    rest['aria-label'] ?? (typeof caption === 'string' ? caption : undefined) ?? t('table');
  return (
    <div
      ref={scrollRef}
      className="ui-table-scroll"
      data-mobile={cards ? 'cards' : undefined}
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
              <th
                key={c.key}
                scope="col"
                data-align={alignAttr(c.align)}
                data-hide-mobile={c.hideOnMobile ? '' : undefined}
              >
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
                  <td
                    key={c.key}
                    data-align={alignAttr(c.align)}
                    data-card={cardRole(c)}
                    data-hide-mobile={c.hideOnMobile ? '' : undefined}
                  >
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
