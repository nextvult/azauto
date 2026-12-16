import { useTranslation } from 'react-i18next';
import type { CustomField } from '@/app/bootQueries';
import { Checkbox, Field, Input, Select } from '@/ui';

export type CustomFieldInputProps = {
  def: CustomField;
  value: unknown;
  /** Matn turlari debounce bilan, tanlov/sana/belgi darhol (F.11.2). */
  onChange: (value: string | boolean, immediate: boolean) => void;
  error?: string | undefined;
};

const asText = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';

/** Qo'shimcha maydon turi bo'yicha input (1.10.1, manba 6.3). */
export function CustomFieldInput({ def, value, onChange, error }: CustomFieldInputProps) {
  const { t } = useTranslation('clientCard');
  switch (def.type) {
    case 'BOOLEAN':
      return (
        <div className="ui-field">
          <Checkbox
            label={def.name}
            checked={value === true}
            onChange={(e) => onChange(e.target.checked, true)}
          />
          {error && (
            <div className="ui-field-error" role="alert">
              {error}
            </div>
          )}
        </div>
      );
    case 'SELECT':
      return (
        <Field label={def.name} error={error}>
          <Select
            value={asText(value)}
            placeholder={t('field.notSelected')}
            options={def.options.map((o) => ({ value: o, label: o }))}
            onChange={(e) => onChange(e.target.value, true)}
          />
        </Field>
      );
    case 'DATE':
      return (
        <Field label={def.name} error={error}>
          {/* Debounce bilan: sana klaviaturadan yozilganda yil har raqamda o'zgaradi (0002, 0020…). */}
          <Input
            type="date"
            value={asText(value)}
            onChange={(e) => onChange(e.target.value, false)}
          />
        </Field>
      );
    case 'NUMBER':
      return (
        <Field label={def.name} error={error}>
          <Input
            inputMode="decimal"
            value={asText(value)}
            onChange={(e) => onChange(e.target.value, false)}
          />
        </Field>
      );
    case 'PHONE':
      return (
        <Field label={def.name} error={error}>
          <Input
            type="tel"
            value={asText(value)}
            onChange={(e) => onChange(e.target.value, false)}
          />
        </Field>
      );
    case 'TEXT':
      return (
        <Field label={def.name} error={error}>
          <Input value={asText(value)} onChange={(e) => onChange(e.target.value, false)} />
        </Field>
      );
  }
}
