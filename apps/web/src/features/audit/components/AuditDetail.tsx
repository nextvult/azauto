import { useTranslation } from 'react-i18next';
import { Table, type TableColumn } from '@/ui';
import { buildFieldRows, type FieldRow } from '../detail';
import type { AuditEntry } from '../types';

function Value({ value, present }: { value: unknown; present: boolean }) {
  if (!present || value === null || value === undefined) return <span aria-hidden>—</span>;
  if (typeof value === 'string') return <span>{value}</span>;
  if (typeof value === 'number' || typeof value === 'boolean') return <span>{String(value)}</span>;
  return <pre className="audit-json">{JSON.stringify(value, null, 2)}</pre>;
}

export function AuditDetail({ entry }: { entry: AuditEntry }) {
  const { t } = useTranslation('audit');
  const rows = buildFieldRows(entry);
  const isChange = entry.before !== null && entry.after !== null;
  const columns: TableColumn<FieldRow>[] = [
    {
      key: 'field',
      header: t('detail.field'),
      cell: (r) => <code className="audit-code">{r.field}</code>,
    },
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
    <div className="audit-detail">
      <Table
        columns={columns}
        rows={rows}
        rowKey={(r) => r.field}
        aria-label={t('detail.title')}
        empty={t('detail.noFields')}
      />
      {(entry.ip || entry.requestId) && (
        <p className="audit-detail__meta">
          {entry.ip && <span>{t('detail.ip', { ip: entry.ip })}</span>}
          {entry.ip && entry.requestId && ' · '}
          {entry.requestId && <span>{t('detail.requestId', { id: entry.requestId })}</span>}
        </p>
      )}
    </div>
  );
}
