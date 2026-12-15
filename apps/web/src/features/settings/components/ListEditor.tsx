import { useId } from 'react';
import { useFieldArray } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, EmptyState, Field, Input } from '@/ui';
import { errorAt } from '../form';
import type { SettingsFormApi } from '../useSettingsForm';

export type ListColumn = {
  /** Qator ichidagi maydon nomi (`code`, `name`, `value`…). */
  name: string;
  /** Tarjima qilingan sarlavha. */
  label: string;
  kind?: 'text' | 'number' | 'checkbox';
  hint?: string;
};

type Props = {
  api: SettingsFormApi;
  /** Forma yo'li = sozlama kaliti (`deals.lostReasons`). */
  path: string;
  title: string;
  description?: string;
  columns: readonly ListColumn[];
  newRow: () => Record<string, unknown>;
  /** Registr sxemasidagi `max` — undan ko'p qo'shib bo'lmaydi. */
  max: number;
};

/**
 * Sozlama ro'yxati muharriri (F.8.1 `/settings/lists`): qo'shish, tahrirlash, o'chirish va tartib.
 * Saqlash — umumiy «Saqlash» tugmasi bilan (F.11.1); ro'yxat tartibi qiymatdagi tartib.
 */
export function ListEditor({ api, path, title, description, columns, newRow, max }: Props) {
  const { t } = useTranslation('settings');
  const headingId = useId();
  const { control, register, formState } = api.form;
  const { fields, append, remove, move } = useFieldArray({ control, name: path });
  const listError = errorAt(formState.errors, path);

  return (
    <section aria-labelledby={headingId} className="settings-list">
      <h2 id={headingId}>{title}</h2>
      {description && <p className="settings-hint">{description}</p>}
      {listError && <p role="alert">{listError}</p>}
      {fields.length === 0 ? (
        <EmptyState title={t('lists.empty')} />
      ) : (
        <ol aria-label={title}>
          {fields.map((row, i) => {
            const n = i + 1;
            return (
              <li key={row.id} aria-label={t('lists.row', { n })}>
                {columns.map((col) => {
                  const name = `${path}.${i}.${col.name}`;
                  if (col.kind === 'checkbox') {
                    return <Checkbox key={col.name} {...register(name)} label={col.label} />;
                  }
                  return (
                    <Field
                      key={col.name}
                      label={col.label}
                      hint={col.hint}
                      error={errorAt(formState.errors, name)}
                    >
                      <Input
                        {...register(name, col.kind === 'number' ? { valueAsNumber: true } : {})}
                        {...(col.kind === 'number' ? { type: 'number', inputMode: 'numeric' } : {})}
                      />
                    </Field>
                  );
                })}
                {api.canManage && (
                  <div className="settings-list__row-actions">
                    <Button
                      variant="ghost"
                      onClick={() => move(i, i - 1)}
                      disabled={i === 0}
                      aria-label={t('lists.moveUp', { n })}
                    >
                      {t('lists.upSymbol')}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => move(i, i + 1)}
                      disabled={i === fields.length - 1}
                      aria-label={t('lists.moveDown', { n })}
                    >
                      {t('lists.downSymbol')}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => remove(i)}
                      aria-label={t('lists.remove', { n })}
                    >
                      {t('common:delete')}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {api.canManage && fields.length < max && (
        <Button onClick={() => append(newRow())} aria-label={t('lists.addTo', { list: title })}>
          {t('common:add')}
        </Button>
      )}
    </section>
  );
}
