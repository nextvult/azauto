import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { CustomField } from '@/app/bootQueries';
import { ClientsIcon } from '../../icons';
import { useFieldError, type ClientFormProps } from '../fieldError';
import { CustomFieldInput } from './CustomFieldInput';

export type ExtraTabProps = ClientFormProps & { defs: readonly CustomField[] };

/**
 * «Qo'shimcha» ichki sahifasi (`/clients/:id/extra`): kompaniya maydonlari (1.10). Avval «Mijoz»
 * tabining pastida edi — maydonlar ko'p bo'lsa asosiy tab cho'zilmasin deb alohida. Forma bitta
 * (karta darajasida), avtosaqlash va ziddiyat oynasi o'zgarmaydi.
 */
export function ExtraTab({ defs, form, serverErrors }: ExtraTabProps) {
  const { t } = useTranslation('clientCard');
  const fieldError = useFieldError({ form, serverErrors });
  const id = useId();
  return (
    <div className="client-card__main">
      <section aria-labelledby={id} className="client-card__block client-card__custom">
        <h4 id={id} className="client-card__block-title">
          <ClientsIcon name="tag" />
          {t('section.customFields')}
          <span className="client-card__block-note">{t('section.customFieldsNote')}</span>
        </h4>
        <div className="client-card__rows">
          {defs.map((def) => {
            const key = `cf.${def.id}` as const;
            return (
              <CustomFieldInput
                key={def.id}
                def={def}
                value={form.value(key)}
                error={fieldError(key)}
                onChange={(v, immediate) => form.set(key, v, { immediate })}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
}
