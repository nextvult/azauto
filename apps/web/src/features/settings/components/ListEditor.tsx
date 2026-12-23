import type { SettingKey } from '@azauto/shared';
import { useId, type CSSProperties } from 'react';
import { useFieldArray } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, EmptyState, Field, Input } from '@/ui';
import { errorAt } from '../form';
import { SettingsIcon } from '../icons';
import type { SettingsFormApi } from '../useSettingsForm';
import { ResetToDefault } from './SettingsForm';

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
    ...(api.canManage ? ['64px', '34px'] : []),
  ].join(' ');
  const add =
    api.canManage && fields.length < max ? (
      <Button
        variant="soft"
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
            <SettingsIcon name="list" />
            {title}
          </h2>
          {description && <p className="settings-card__hint">{description}</p>}
        </div>
        {/* Boshqa bo'limlardagidek: o'zgartirilgan ro'yxatni standartga qaytarish (tasdiq bilan). */}
        <div className="settings-list__reset">
          <ResetToDefault api={api} settingKey={path as SettingKey} name={title} />
        </div>
      </header>
      {listError && (
        <p role="alert" className="settings-error settings-list__error">
          {listError}
        </p>
      )}
      {fields.length === 0 ? (
        <EmptyState title={t('lists.empty')} />
      ) : (
        <div
          className="settings-list__table"
          style={{ '--list-cols': gridColumns } as CSSProperties}
        >
          {/* Ustun sarlavhalari (maket .soz-bosqich.sarlavha); qatordagi yorliqlar ekran o'quvchi uchun */}
          <div className="settings-list__row settings-list__head" aria-hidden="true">
            <span>№</span>
            {columns.map((col) => (
              <span key={col.name}>{col.label}</span>
            ))}
            {api.canManage && (
              <>
                <span>{t('lists.order')}</span>
                <span />
              </>
            )}
          </div>
          <ol aria-label={title} className="settings-list__rows">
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
                          {...(col.kind === 'number'
                            ? { type: 'number', inputMode: 'numeric' }
                            : {})}
                        />
                      </Field>
                    );
                  })}
                  {api.canManage && (
                    <>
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
                      </div>
                      <div className="settings-list__row-actions">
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
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {add && <div className="settings-card__foot">{add}</div>}
    </section>
  );
}
