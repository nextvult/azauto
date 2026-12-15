import type { CustomFieldType } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { useCustomFieldsQuery, usePublicSettingsQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { Banner, Button, Dialog, ErrorState, Spinner, toast } from '@/ui';
import { CardPreview } from '../components/CardPreview';
import { FieldRowEditor } from '../components/FieldRowEditor';
import {
  isDirty,
  LIMITS,
  moveRow,
  newRow,
  removeRow,
  rowErrorsFromDetails,
  rowsFromDefs,
  toBody,
  updateRow,
  validateRows,
  type FieldRow,
  type RowErrors,
} from '../model';
import { useSaveCustomFields } from '../queries';
import '../customFields.css';

/** Manba 4.10 «Tez qo'shish g'oyalari» — nomi joriy tilda i18n'dan, turi shu yerda. */
const IDEAS: ReadonlyArray<{ key: string; type: CustomFieldType }> = [
  { key: 'city', type: 'TEXT' },
  { key: 'year', type: 'NUMBER' },
  { key: 'vin', type: 'TEXT' },
  { key: 'plate', type: 'TEXT' },
  { key: 'birthday', type: 'DATE' },
  { key: 'extraPhone', type: 'PHONE' },
  { key: 'regular', type: 'BOOLEAN' },
];

/**
 * `/settings/custom-fields` — Mijoz maydonlari (F.8.1, manba 4.10, TZ 1.10): turlar, variantlar,
 * segment, ↑ ↓ tartib, ✕ o'chirish (saqlangan maydon — tasdiq bilan), «Kartada shunday ko'rinadi»,
 * **Saqlash** (`PUT`, butun ro'yxat; nomsiz qatorlar tashlanadi). Ruxsat — marshrutda.
 * Backendda «majburiy» belgisi va ishlatilayotgan maydonni o'chirish cheklovi yo'q (1.10): o'chirilgan
 * maydon qiymatlari bazada qoladi, lekin ko'rinmaydi (1.10.4) — ogohlantirish shuni aytadi.
 */
export default function CustomFieldsPage() {
  const { t } = useTranslation('customFields');
  const query = useCustomFieldsQuery();
  const settings = usePublicSettingsQuery();
  const segment = useSegment();
  const save = useSaveCustomFields();
  /** `null` — tahrir boshlanmagan: server ro'yxati ko'rsatiladi (yangilansa ham). */
  const [edited, setEdited] = useState<FieldRow[] | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<RowErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<FieldRow | null>(null);

  if (query.isPending) return <Spinner label={t('common:loading')} />;
  if (query.isError) {
    return (
      <ErrorState
        message={errorMessage(query.error)}
        requestId={query.error.requestId}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const defs = query.data;
  const rows = edited ?? rowsFromDefs(defs);
  const dirty = isDirty(rows, defs);
  const showSegment = (settings.data?.['company.segments']?.length ?? 1) > 1;
  const errors: RowErrors = { ...serverErrors, ...(submitted ? validateRows(rows) : {}) };
  const errorText = (key: string): string | undefined => {
    const code = errors[key];
    return code ? t(`validation.${code}`, { max: LIMITS.name, fields: LIMITS.fields }) : undefined;
  };

  const change = (next: FieldRow[]) => {
    setEdited(next);
    setServerErrors({});
  };

  const remove = (row: FieldRow) => {
    if (row.id) setConfirmRemove(row);
    else change(removeRow(rows, row.uid));
  };

  const existing = new Set(rows.map((r) => r.name.trim().toLocaleLowerCase()));
  const ideas = IDEAS.filter((i) => !existing.has(t(`ideas.${i.key}`).toLocaleLowerCase()));

  const onSave = () => {
    setSubmitted(true);
    setFormError(null);
    setServerErrors({});
    const found = validateRows(rows);
    if (Object.keys(found).length > 0) {
      setFormError(t(found.form ? 'validation.TOO_MANY' : 'invalid', { fields: LIMITS.fields }));
      return;
    }
    save.mutate(toBody(rows), {
      onSuccess: () => {
        setEdited(null);
        setSubmitted(false);
        toast.success(t('saved'));
      },
      onError: (err) => {
        if (isApiError(err) && err.code === 'VALIDATION_ERROR') {
          setServerErrors(rowErrorsFromDetails(err.details, rows));
          setFormError(t('invalid'));
        } else {
          setFormError(errorMessage(err));
        }
      },
    });
  };

  return (
    <div className="cf-page">
      <header className="cf-page__head">
        <p className="cf-hint">{t('intro')}</p>
      </header>
      <div className="cf-layout">
        <div className="cf-main">
          {formError && (
            <Banner tone="danger" role="alert">
              {formError}
            </Banner>
          )}
          {rows.length === 0 && <p className="cf-hint">{t('empty')}</p>}
          {rows.map((row, i) => (
            <FieldRowEditor
              key={row.uid}
              row={row}
              index={i}
              isFirst={i === 0}
              isLast={i === rows.length - 1}
              showSegment={showSegment}
              onChange={(patch) => change(updateRow(rows, row.uid, patch))}
              onMove={(delta) => change(moveRow(rows, i, delta))}
              onRemove={() => remove(row)}
              error={(key) => errorText(`${row.uid}.${key}`)}
            />
          ))}
          <div className="cf-toolbar">
            <Button
              onClick={() => change([...rows, newRow()])}
              disabled={rows.length >= LIMITS.fields}
            >
              {t('add')}
            </Button>
          </div>
          {ideas.length > 0 && (
            <div className="cf-ideas" role="group" aria-label={t('ideas.title')}>
              <span className="cf-hint">{t('ideas.title')}</span>
              {ideas.map((idea) => (
                <Button
                  key={idea.key}
                  variant="ghost"
                  disabled={rows.length >= LIMITS.fields}
                  onClick={() =>
                    change([...rows, newRow({ name: t(`ideas.${idea.key}`), type: idea.type })])
                  }
                >
                  {t('ideas.add', { name: t(`ideas.${idea.key}`) })}
                </Button>
              ))}
            </div>
          )}
          <div className="cf-toolbar">
            <Button variant="primary" loading={save.isPending} disabled={!dirty} onClick={onSave}>
              {t('common:save')}
            </Button>
            {dirty && <span className="cf-hint">{t('unsaved')}</span>}
          </div>
        </div>
        <CardPreview rows={rows} segment={segment} />
      </div>

      <Dialog
        open={confirmRemove !== null}
        onClose={() => setConfirmRemove(null)}
        title={t('remove.title')}
        footer={
          <>
            <Button onClick={() => setConfirmRemove(null)}>{t('common:cancel')}</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirmRemove) change(removeRow(rows, confirmRemove.uid));
                setConfirmRemove(null);
              }}
            >
              {t('remove.submit')}
            </Button>
          </>
        }
      >
        <p>{confirmRemove ? t('remove.confirm', { name: confirmRemove.name }) : null}</p>
      </Dialog>
    </div>
  );
}
