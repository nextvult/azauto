import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { Field, Input, Select, toast } from '@/ui';
import { FormDialog } from './FormDialog';
import { quickAddForm, toCreateBody, type QuickAddValues } from './forms';
import { useCreateClient } from './mutations';

// 1.13.3 / F.8.7: tez qo'shish — ism, telefon, mashina (ixtiyoriy). Maydonlar backend sxemasidan
// (`clientCreateBody`). `409 CLIENT_EXISTS` → mavjud kartani ochish taklifi (`details.clientId`).

function existingClientId(e: unknown): string | null {
  if (!isApiError(e) || (e.code !== 'CLIENT_EXISTS' && e.code !== 'CLIENT_PHONE_TAKEN'))
    return null;
  const d = e.details as { clientId?: unknown } | undefined;
  return typeof d?.clientId === 'string' ? d.clientId : null;
}

export function QuickAddClientDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('deals');
  const settings = usePublicSettingsQuery();
  const vehicleTypes = settings.data?.['vehicles.types'] ?? [];
  const create = useCreateClient();
  const form = useForm<QuickAddValues>({
    resolver: zodResolver(quickAddForm),
    defaultValues: { name: '', phone: '', vehicleModel: '', vehicleTypeCode: '' },
  });
  const { errors, isSubmitting } = form.formState;
  const existing = existingClientId(create.error);

  const fieldError = (field: keyof QuickAddValues): string | undefined => {
    const err = errors[field];
    if (!err) return undefined;
    if (err.type === 'server' && err.message) return err.message;
    return t(`quickAdd.validation.${field}`);
  };

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await create.mutateAsync(toCreateBody(v));
      toast.success(t('quickAdd.done', { name: v.name }));
      onClose();
    } catch (e) {
      if (mapFieldErrors(e, form.setError)) return;
      if (isApiError(e) && (e.code === 'CLIENT_PHONE_INVALID' || e.code === 'CLIENT_PHONE_TAKEN')) {
        form.setError('phone', { type: 'server', message: errorMessage(e) }, { shouldFocus: true });
        return;
      }
      form.setError('root.server', { type: 'server', message: errorMessage(e) });
    }
  });

  return (
    <FormDialog
      title={t('quickAdd.title')}
      onClose={onClose}
      onSubmit={onSubmit}
      submitting={isSubmitting}
      submitLabel={t('quickAdd.submit')}
      rootError={errors.root?.server?.message}
    >
      {existing && (
        <p className="deal-form-note">
          <Link to={`/clients/${existing}`} onClick={onClose}>
            {t('quickAdd.openExisting')}
          </Link>
        </p>
      )}
      <div className="deal-form-grid">
        <Field label={t('quickAdd.phone')} required error={fieldError('phone')}>
          <Input type="tel" inputMode="tel" autoComplete="off" {...form.register('phone')} />
        </Field>
        <Field label={t('quickAdd.name')} required error={fieldError('name')}>
          <Input autoComplete="off" {...form.register('name')} />
        </Field>
        <Field label={t('quickAdd.vehicleModel')} error={fieldError('vehicleModel')}>
          <Input autoComplete="off" {...form.register('vehicleModel')} />
        </Field>
        {vehicleTypes.length > 0 && (
          <Field label={t('quickAdd.vehicleType')}>
            <Select
              {...form.register('vehicleTypeCode')}
              placeholder={t('quickAdd.vehicleTypeNone')}
              options={vehicleTypes.map((v) => ({ value: v.code, label: v.name }))}
            />
          </Field>
        )}
      </div>
    </FormDialog>
  );
}
