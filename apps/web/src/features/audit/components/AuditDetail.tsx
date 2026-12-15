import { useTranslation } from 'react-i18next';
import { Table, type TableColumn } from '@/ui';
import { buildFieldRows, type FieldRow } from '../detail';
import type { AuditEntry } from '../types';

function Value({ value, present }: { value: unknown; present: boolean }) {
  if (!present || value === null || value === undefined) return <span aria-hidden>—</span>;
  if (typeof value === 'string') return <span>{value}</span>;
  if (typeof value === 'number' || typeof value === 'boolean') return <span>{String(value)}</span>;
  return (
    <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-family-mono)' }}>
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

export function AuditDetail({ entry }: { entry: AuditEntry }) {
  const { t } = useTranslation('audit');
  const rows = buildFieldRows(entry);
  const isChange = entry.before !== null && entry.after !== null;
  const columns: TableColumn<FieldRow>[] = [
    { key: 'field', header: t('detail.field'), cell: (r) => <code>{r.field}</code> },
    ...(entry.before !== null
      ? [
          {
            key: 'before',
            header: isChange ? t('detail.before') : t('detail.value'),
            cell: (r: FieldRow) => <Value value={r.before} present={r.hasBefore} />,
          },
        ]
      : []),
    ...(entry.after !== null && isChange
      ? [
          {
            key: 'after',
            header: t('detail.after'),
            cell: (r: FieldRow) => <Value value={r.after} present={r.hasAfter} />,
          },
        ]
      : []),
    ...(entry.before === null
      ? [
          {
            key: 'value',
            header: t('detail.value'),
            cell: (r: FieldRow) => <Value value={r.after} present={r.hasAfter} />,
          },
        ]
      : []),
  ];
  return (
    <div style={{ marginTop: 'var(--space-2)' }}>
      <Table
        columns={columns}
        rows={rows}
        rowKey={(r) => r.field}
        aria-label={t('detail.title')}
        empty={t('detail.noFields')}
      />
      {(entry.ip || entry.requestId) && (
        <p style={{ fontSize: 'var(--font-size-xs)' }}>
          {entry.ip && <span>{t('detail.ip', { ip: entry.ip })}</span>}
          {entry.ip && entry.requestId && ' · '}
          {entry.requestId && <span>{t('detail.requestId', { id: entry.requestId })}</span>}
        </p>
      )}
    </div>
  );
}
