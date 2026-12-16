import { useTranslation } from 'react-i18next';
import { Button, Checkbox, Field, Input, Select } from '@/ui';
import {
  addField,
  FORM_FIELD_TYPES,
  LIMITS,
  moveField,
  removeField,
  updateField,
  type FieldDraft,
  type FormDraft,
  type MapTarget,
} from '../formModel';
import { LsIcon } from '../icons';

type Props = {
  form: FormDraft;
  onChange: (form: FormDraft) => void;
  mapTargets: readonly MapTarget[];
  /** Tarjima qilingan xato yo'l bo'yicha (`form.fields.0.label`). */
  error: (path: string) => string | undefined;
};

/**
 * «Forma maydonlari» (manba 4.9): har savol — mijoz ko'radigan matn, CRM'da qayerga yoziladi,
 * turi (Matn / Telefon / Katta matn), Majburiy belgisi; ↑ ↓ tartib, ✕ o'chirish, «Savol qo'shish».
 * Tartib tugmalar bilan (klaviatura bilan ham ishlaydi, telefonda sudrash shart emas, F.14.4).
 */
export function FormFieldsEditor({ form, onChange, mapTargets, error }: Props) {
  const { t } = useTranslation('leadSources');
  const set = (i: number, patch: Partial<FieldDraft>) => onChange(updateField(form, i, patch));
  const typeOptions = FORM_FIELD_TYPES.map((v) => ({ value: v, label: t(`fieldType.${v}`) }));
  const mapOptions = mapTargets.map((m) => ({
    value: m.value,
    label: t(m.labelKey, { name: m.label ?? '' }),
  }));
  const last = form.fields.length - 1;

  return (
    <div className="ls-fields">
      {form.fields.map((f, i) => {
        const n = i + 1;
        return (
          <fieldset key={f.uid} className="ls-field-row">
            <legend className="ls-field-row__legend">{t('fields.row', { n })}</legend>
            <Field label={t('fields.label')} required error={error(`form.fields.${i}.label`)}>
              <Input
                value={f.label}
                maxLength={LIMITS.label}
                onChange={(e) => set(i, { label: e.target.value })}
              />
            </Field>
            <Field label={t('fields.type')}>
              <Select
                value={f.type}
                options={typeOptions}
                onChange={(e) => set(i, { type: e.target.value as FieldDraft['type'] })}
              />
            </Field>
            <Field label={t('fields.mapTo')} error={error(`form.fields.${i}.mapTo`)}>
              <Select
                value={f.mapTo}
                options={mapOptions}
                onChange={(e) => set(i, { mapTo: e.target.value })}
              />
            </Field>
            <Field
              label={t('fields.key')}
              hint={t('fields.keyHint')}
              required
              error={error(`form.fields.${i}.key`)}
            >
              <Input
                value={f.key}
                maxLength={40}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => set(i, { key: e.target.value })}
              />
            </Field>
            <Checkbox
              label={t('fields.required')}
              checked={f.required}
              onChange={(e) => set(i, { required: e.target.checked })}
            />
            <div className="ls-field-row__actions settings-icon-actions">
              <Button
                variant="ghost"
                data-size="sm"
                data-icon-only=""
                aria-label={t('fields.upLabel', { n })}
                disabled={i === 0}
                onClick={() => onChange(moveField(form, i, -1))}
              >
                <LsIcon name="up" />
              </Button>
              <Button
                variant="ghost"
                data-size="sm"
                data-icon-only=""
                aria-label={t('fields.downLabel', { n })}
                disabled={i === last}
                onClick={() => onChange(moveField(form, i, 1))}
              >
                <LsIcon name="down" />
              </Button>
              <Button
                variant="ghost"
                data-size="sm"
                data-icon-only=""
                className="settings-danger-icon"
                aria-label={t('fields.removeLabel', { n })}
                onClick={() => onChange(removeField(form, i))}
              >
                <LsIcon name="close" />
              </Button>
            </div>
          </fieldset>
        );
      })}
      {error('form.fields') && (
        <p className="ls-error" role="alert">
          {error('form.fields')}
        </p>
      )}
      <Button
        data-size="sm"
        className="ls-fields__add"
        onClick={() => onChange(addField(form))}
        disabled={form.fields.length >= LIMITS.maxFields}
      >
        {t('fields.add')}
      </Button>
    </div>
  );
}
