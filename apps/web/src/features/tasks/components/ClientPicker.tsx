import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Button, Field, Input, Spinner } from '@/ui';
import { useClientSearch } from '../queries';
import { IconSearch } from './icons';
import type { ClientOption } from '../types';

export type ClientPickerProps = {
  value: ClientOption | null;
  onChange: (c: ClientOption | null) => void;
  error?: string | undefined;
};

/** Mijozni nomi, raqami yoki telefoni bo'yicha qidirib tanlash (kamida 2 belgi, F.5.3). */
export function ClientPicker({ value, onChange, error }: ClientPickerProps) {
  const { t } = useTranslation('tasks');
  const [raw, setRaw] = useState('');
  const { term, enabled } = useSearchTerm(raw);
  const search = useClientSearch(term, enabled);

  if (value) {
    return (
      <div className="task-dialog-client">
        <span className="task-dialog-client__label">{t('dialog.client')}</span>
        <div className="task-dialog-client__value">
          <strong>
            #{value.number} {value.name}
          </strong>
          <Button variant="ghost" onClick={() => onChange(null)}>
            {t('dialog.clientChange')}
          </Button>
        </div>
      </div>
    );
  }

  const items = search.data?.items ?? [];
  return (
    <div className="task-client-picker">
      <span className="task-client-picker__icon" aria-hidden="true">
        <IconSearch />
      </span>
      <Field label={t('dialog.client')} hint={t('dialog.clientHint')} error={error} required>
        <Input
          type="search"
          autoComplete="off"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />
      </Field>
      {enabled && search.isFetching && <Spinner label={t('common:loading')} size="sm" />}
      {enabled && search.isSuccess && items.length === 0 && (
        <p className="task-dialog-note">{t('dialog.clientNone')}</p>
      )}
      {items.length > 0 && (
        <ul className="task-client-picker__results" aria-label={t('dialog.clientResults')}>
          {items.map((c) => (
            <li key={c.id}>
              <Button variant="ghost" onClick={() => onChange(c)}>
                #{c.number} {c.name}
                {c.primaryPhone ? ` · ${c.primaryPhone}` : ''}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
