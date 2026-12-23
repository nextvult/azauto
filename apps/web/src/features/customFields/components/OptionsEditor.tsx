import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input } from '@/ui';
import { CfIcon } from '../icons';
import { addOptions, LIMITS } from '../model';

type Props = {
  options: readonly string[];
  /** Maydon nomi (bo'sh bo'lsa «Maydon N») — o'chirish tugmasi nomi maydonlar orasida takrorlanmasin. */
  fieldName: string;
  onChange: (options: string[]) => void;
  error?: string | undefined;
};

/** «Tanlash» variantlari (manba 4.10): vergul bilan yoki Enter bosib qo'shiladi, ✕ bilan olinadi. */
export function OptionsEditor({ options, fieldName, onChange, error }: Props) {
  const { t } = useTranslation('customFields');
  const [draft, setDraft] = useState('');

  const commit = () => {
    if (!draft.trim()) return;
    onChange(addOptions(options, draft));
    setDraft('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    }
  };

  return (
    <div className="cf-options">
      <Field label={t('options.label')} hint={t('options.hint')} error={error}>
        <Input
          value={draft}
          placeholder={t('options.placeholder')}
          maxLength={LIMITS.option * 4}
          disabled={options.length >= LIMITS.options}
          onChange={(e) => {
            const v = e.target.value;
            // Vergul yozilishi bilan oldingi qism variantga aylanadi.
            if (v.includes(',')) {
              onChange(addOptions(options, v));
              setDraft('');
            } else {
              setDraft(v);
            }
          }}
          onKeyDown={onKeyDown}
          onBlur={commit}
        />
      </Field>
      {options.length > 0 && (
        <ul className="cf-options__list" aria-label={t('options.listLabel')}>
          {options.map((o) => (
            <li key={o} className="cf-options__item">
              <span>{o}</span>
              <Button
                variant="ghost"
                data-size="sm"
                data-icon-only=""
                className="cf-options__remove"
                aria-label={t('options.remove', { option: o, field: fieldName })}
                onClick={() => onChange(options.filter((x) => x !== o))}
              >
                <CfIcon name="close" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
