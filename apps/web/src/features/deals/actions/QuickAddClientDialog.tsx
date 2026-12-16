import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { Field, Input, Select, toast } from '@/ui';
import { CarIcon, PhoneIcon } from '../icons';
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

export function QuickAddClientDialog({
  onClose,
  open = true,
}: {
  onClose: () => void;
  open?: boolean;
}) {
  const { t } = useTranslation('deals');
  const settings = usePublicSettingsQuery();
  const vehicleTypes = settings.data?.['vehicles.types'] ?? [];
  const create = useCreateClient();
  const form = useForm<QuickAddValues>({
    resolver: zodResolver(quickAddForm),
    defaultValues: { name: '', phone: '', vehicleModel: '', vehicleTypeCode: '' },
  });
  const { errors, isSubmitting, isDirty } = form.formState;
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
      open={open}
      title={t('quickAdd.title')}
      description={t('quickAdd.description')}
      descriptionMd
      width={560}
      onClose={onClose}
      onSubmit={onSubmit}
      submitting={isSubmitting}
      dirty={isDirty}
      submitLabel={t('quickAdd.submit')}
      submitIcon
      requiredNote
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
        <p className="deal-form-group">
          <PhoneIcon />
          {t('quickAdd.groupContact')}
        </p>
        <div className="deal-form-wide">
          <Field label={t('quickAdd.phone')} required error={fieldError('phone')}>
            {(control) => (
              <span className="deal-input-ico">
                <PhoneIcon />
                <Input
                  {...control}
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder={t('quickAdd.phonePlaceholder')}
                  {...form.register('phone')}
                />
              </span>
            )}
          </Field>
        </div>
        <Field label={t('quickAdd.name')} required error={fieldError('name')}>
          <Input
            autoComplete="off"
            placeholder={t('quickAdd.namePlaceholder')}
            {...form.register('name')}
          />
        </Field>
        <p className="deal-form-group">
          <CarIcon />
          {t('quickAdd.groupVehicle')}
        </p>
        <Field label={t('quickAdd.vehicleModel')} error={fieldError('vehicleModel')}>
          <Input
            autoComplete="off"
            placeholder={t('quickAdd.vehicleModelPlaceholder')}
            {...form.register('vehicleModel')}
          />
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
