import { useId, type CSSProperties } from 'react';
import { useFieldArray } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, EmptyState, Field, Input } from '@/ui';
import { errorAt } from '../form';
import { SettingsIcon } from '../icons';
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

  const textCols = columns.filter((c) => c.kind !== 'checkbox').length;
  const checkCols = columns.length - textCols;
  // № | matn ustunlari | belgilash katakchalari | amallar (kompyuterda; telefonda CSS bitta ustun qiladi)
  const gridColumns = [
    '24px',
    `repeat(${textCols}, minmax(100px, 1fr))`,
    ...Array.from({ length: checkCols }, () => 'minmax(90px, 0.8fr)'),
    ...(api.canManage ? ['auto'] : []),
  ].join(' ');
  const add =
    api.canManage && fields.length < max ? (
      <Button
        data-size="sm"
        onClick={() => append(newRow())}
        aria-label={t('lists.addTo', { list: title })}
      >
        <SettingsIcon name="plus" />
        {t('common:add')}
      </Button>
    ) : null;

  return (
    <section aria-labelledby={headingId} className="settings-card settings-list">
      <header className="settings-card__head">
        <div className="settings-card__heading">
          <h2 id={headingId} className="settings-card__title">
            {title}
          </h2>
          {description && <p className="settings-card__hint">{description}</p>}
        </div>
        {add && <div className="settings-card__actions">{add}</div>}
      </header>
      {listError && (
        <p role="alert" className="settings-error settings-list__error">
          {listError}
        </p>
      )}
      {fields.length === 0 ? (
        <EmptyState title={t('lists.empty')} />
      ) : (
        <ol
          aria-label={title}
          className="settings-list__rows"
          style={{ '--list-cols': gridColumns } as CSSProperties}
        >
          {fields.map((row, i) => {
            const n = i + 1;
            return (
              <li key={row.id} aria-label={t('lists.row', { n })} className="settings-list__row">
                <span className="settings-list__n" aria-hidden="true">
                  {n}
                </span>
                {columns.map((col) => {
                  const name = `${path}.${i}.${col.name}`;
                  if (col.kind === 'checkbox') {
                    return (
                      <span key={col.name} className="settings-list__check">
                        <Checkbox {...register(name)} label={col.label} />
                      </span>
                    );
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
                      data-size="sm"
                      data-icon-only=""
                      onClick={() => move(i, i - 1)}
                      disabled={i === 0}
                      aria-label={t('lists.moveUp', { n })}
                    >
                      <SettingsIcon name="up" />
                    </Button>
                    <Button
                      variant="ghost"
                      data-size="sm"
                      data-icon-only=""
                      onClick={() => move(i, i + 1)}
                      disabled={i === fields.length - 1}
                      aria-label={t('lists.moveDown', { n })}
                    >
                      <SettingsIcon name="down" />
                    </Button>
                    <Button
                      variant="ghost"
                      data-size="sm"
                      data-icon-only=""
                      className="settings-danger-icon"
                      onClick={() => remove(i)}
                      aria-label={t('lists.remove', { n })}
                    >
                      <SettingsIcon name="close" />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
