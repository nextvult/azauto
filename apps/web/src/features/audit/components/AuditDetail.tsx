import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Table, type TableColumn } from '@/ui';
import { buildFieldRows, type FieldRow } from '../detail';
import { describeChange, formatValue, itemLabel, type ChangeLine } from '../diff';
import type { AuditEntry } from '../types';

/** Maydon kodi → o'qiladigan nom (`fieldNames`); noma'lum kod o'zi qoladi. */
function fieldName(t: TFunction<'audit'>, field: string): string {
  return field ? t(`fieldNames.${field}`, { defaultValue: field }) : '';
}

function Value({ value, present }: { value: unknown; present: boolean }) {
  const { t, i18n } = useTranslation('audit');
  if (!present || value === null || value === undefined) return <span aria-hidden>—</span>;
  if (typeof value === 'boolean') return <span>{value ? t('detail.yes') : t('detail.no')}</span>;
  // Bir tomonli ro'yxat (yaratish/o'chirish): elementlar nomi bilan.
  if (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'object' && v)) {
    return (
      <ul className="audit-changes">
        {value.map((v, i) => (
          <li key={i}>{itemLabel(v as Record<string, unknown>, i18n.language)}</li>
        ))}
      </ul>
    );
  }
  return <span className="audit-value">{formatValue(value)}</span>;
}

function ChangeItem({ line }: { line: ChangeLine }) {
  const { t } = useTranslation('audit');
  if (line.kind === 'added' || line.kind === 'removed') {
    return (
      <li data-kind={line.kind}>
        <span className="audit-changes__tag">{t(`detail.${line.kind}`)}:</span> {line.label}
      </li>
    );
  }
  if (line.kind === 'reordered') {
    return (
      <li data-kind="reordered">
        <span className="audit-changes__tag">{t('detail.reordered')}:</span> {line.label}
      </li>
    );
  }
  const field = fieldName(t, line.field);
  return (
    <li data-kind="changed">
      {/* Obyekt ichki maydoni (`field` bo'sh): `label` — maydon kodi, nomi tarjimadan. */}
      <span className="audit-changes__tag">
        {line.field ? line.label : fieldName(t, line.label)}
      </span>
      {field && <> · {field}</>}: <del>{formatValue(line.before)}</del> →{' '}
      <ins>{formatValue(line.after)}</ins>
    </li>
  );
}

/**
 * Audit yozuvi tafsiloti (E-04): oddiy maydonlar — «maydon | eski | yangi» jadvali; ro'yxat yoki
 * obyekt qiymatlar (voronka bosqichlari, mijoz maydonlari, sozlama ro'yxatlari) — «nima qo'shildi,
 * o'chirildi, o'zgardi» ro'yxati. To'liq xom ma'lumot yig'iladigan «JSON» bo'limida qoladi.
 */
export function AuditDetail({ entry }: { entry: AuditEntry }) {
  const { t, i18n } = useTranslation('audit');
  const isChange = entry.before !== null && entry.after !== null;
  const all = buildFieldRows(entry);
  const complex: Array<{ row: FieldRow; lines: ChangeLine[] }> = [];
  const simple: FieldRow[] = [];
  for (const row of all) {
    const lines = isChange ? describeChange(row.before, row.after, i18n.language) : null;
    if (lines) complex.push({ row, lines });
    else simple.push(row);
  }

  const columns: TableColumn<FieldRow>[] = [
    {
      key: 'field',
      header: t('detail.field'),
      cell: (r) => <span title={r.field}>{fieldName(t, r.field)}</span>,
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
      {(simple.length > 0 || complex.length === 0) && (
        <Table
          columns={columns}
          rows={simple}
          rowKey={(r) => r.field}
          aria-label={t('detail.title')}
          empty={t('detail.noFields')}
        />
      )}
      {complex.map(({ row, lines }) => (
        <section
          key={row.field}
          className="audit-detail__group"
          aria-label={fieldName(t, row.field)}
        >
          <h3 className="audit-detail__group-title">{fieldName(t, row.field)}</h3>
          {lines.length === 0 ? (
            <p className="audit-detail__meta">{t('detail.noChanges')}</p>
          ) : (
            <ul className="audit-changes">
              {lines.map((line, i) => (
                <ChangeItem key={i} line={line} />
              ))}
            </ul>
          )}
        </section>
      ))}
      {complex.length > 0 && (
        <details className="audit-detail__raw">
          <summary>{t('detail.raw')}</summary>
          <pre className="audit-json">
            {JSON.stringify({ before: entry.before, after: entry.after }, null, 2)}
          </pre>
        </details>
      )}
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
