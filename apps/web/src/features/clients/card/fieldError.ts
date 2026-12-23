import { useTranslation } from 'react-i18next';
import type { FieldErrorInfo } from './serverErrors';
import type { ClientFormValues } from './types';
import type { AutosaveForm } from './useAutosaveForm';

export type ClientFormProps = {
  form: AutosaveForm<ClientFormValues>;
  serverErrors: Record<string, FieldErrorInfo>;
};

/** Maydon xatosi (F.4.6): mahalliy validatsiya (i18n kaliti) yoki server javobi. */
export function useFieldError({ form, serverErrors }: ClientFormProps) {
  const { t } = useTranslation('clientCard');
  return (field: keyof ClientFormValues): string | undefined => {
    const local = form.fieldErrors[field];
    return local ? t(local) : serverErrors[field]?.message;
  };
}
