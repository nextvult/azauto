/** Jadval (F.1.2): oddiy semantik `<table>`. Katta ro'yxatlar virtualizatsiya bilan feature'da (F.14.2). */
import type { ReactNode, TableHTMLAttributes } from 'react';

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
  return (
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
            <tr key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined}>
              {columns.map((c) => (
                <td key={c.key}>{c.cell(row)}</td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}
