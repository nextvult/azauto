import { normalizePhone, type ClientCreateBody } from '@azauto/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { z } from 'zod';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { Banner, Button, Dialog, Field, Input, Select } from '@/ui';
import { useCreateClient, useVehicleModels } from './queries';

// 1.13.3 / manba 5.4: «Yangi mijoz» oynasi. Maydonlar backend `clientCreateBody` dan:
// ism (1–150), telefon (majburiy, kamida 9 raqam — shared `normalizePhone`), mashina (ixtiyoriy:
// model + tur). Xato xabarlari — `clients:` i18n kalitlari.

const MODEL_SUGGEST_DEBOUNCE_MS = 250;

const formSchema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(150, 'validation.tooLong'),
  phone: z
    .string()
    .trim()
    .min(1, 'validation.required')
    .max(50, 'validation.tooLong')
    .refine((v) => normalizePhone(v) !== null, 'validation.phone'),
  vehicle: z.object({
    model: z.string().trim().max(100, 'validation.tooLong'),
    vehicleTypeCode: z.string(),
  }),
});
type FormValues = z.infer<typeof formSchema>;

const EMPTY: FormValues = { name: '', phone: '', vehicle: { model: '', vehicleTypeCode: '' } };

function toBody(v: FormValues): ClientCreateBody {
  const model = v.vehicle.model.trim();
  return {
    name: v.name.trim(),
    phone: v.phone.trim(),
    ...(model
      ? {
          vehicle: {
            model,
            ...(v.vehicle.vehicleTypeCode ? { vehicleTypeCode: v.vehicle.vehicleTypeCode } : {}),
          },
        }
      : {}),
  };
}

export type NewClientDialogProps = {
  open: boolean;
  onClose: () => void;
  /** Yaratilgach karta ochiladi (manba 5.4). */
  onCreated: (id: string) => void;
};

export function NewClientDialog({ open, onClose, onCreated }: NewClientDialogProps) {
  const { t } = useTranslation('clients');
  const create = useCreateClient();
  const settings = usePublicSettingsQuery();
  const vehicleTypes = settings.data?.['vehicles.types'] ?? [];
  /** `409 CLIENT_EXISTS` → mavjud karta id'si (F.5.5 jadvali). */
  const [existingId, setExistingId] = useState<string | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: EMPTY });
  const { register, handleSubmit, formState, setError, reset, control } = form;
  const closeRef = useRef<(() => void) | null>(null);

  const modelInput = useWatch({ control, name: 'vehicle.model' });
  const modelTerm = useDebouncedValue(modelInput.trim(), MODEL_SUGGEST_DEBOUNCE_MS);
  const models = useVehicleModels(modelTerm, open && modelTerm.length >= 2);

  const close = () => {
    reset(EMPTY);
    setExistingId(null);
    create.reset();
    onClose();
  };

  const submit = handleSubmit((values) => {
    setExistingId(null);
    create.mutate(toBody(values), {
      onSuccess: (card) => {
        reset(EMPTY);
        onCreated(card.id);
      },
      onError: (e) => {
        if (isApiError(e) && e.code === 'CLIENT_EXISTS') {
          const id = (e.details as { clientId?: unknown } | undefined)?.clientId;
          if (typeof id === 'string') setExistingId(id);
          return;
        }
        if (isApiError(e) && e.code === 'CLIENT_PHONE_INVALID') {
          setError('phone', { type: 'server', message: 'validation.phone' });
          return;
        }
        if (mapFieldErrors(e, setError)) return;
        setError('root.server', { type: 'server', message: errorMessage(e) });
      },
    });
  });

  // Klient xatosi — i18n kaliti; server xatosi (`mapFieldErrors`) — tayyor matn.
  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith('validation.') ? t(m) : m;
  const errors = formState.errors;
  const listId = 'clients-new-vehicle-models';

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('create.title')}
      description={<span className="clients-dialog-desc-md">{t('create.phoneHint')}</span>}
      size="sm"
      dirty={formState.isDirty}
      closeRef={closeRef}
      footer={
        <>
          <Button variant="secondary" onClick={() => closeRef.current?.()}>
            {t('common:cancel')}
          </Button>
          <Button type="submit" form="clients-new-form" loading={create.isPending}>
            {t('create.submit')}
          </Button>
        </>
      }
    >
      <form
        id="clients-new-form"
        className="clients-form"
        noValidate
        onSubmit={(e) => void submit(e)}
      >
        <Field label={t('create.name')} required error={msg(errors.name?.message)}>
          <Input autoComplete="off" {...register('name')} />
        </Field>
        <Field label={t('create.phone')} required error={msg(errors.phone?.message)}>
          <Input type="tel" inputMode="tel" autoComplete="off" {...register('phone')} />
        </Field>
        <Field label={t('create.vehicleModel')} error={msg(errors.vehicle?.model?.message)}>
          <Input list={listId} autoComplete="off" {...register('vehicle.model')} />
        </Field>
        <datalist id={listId}>
          {(models.data ?? []).map((m) => (
            <option key={m.id} value={m.name} />
          ))}
        </datalist>
        <Field label={t('create.vehicleType')}>
          <Select
            placeholder={t('create.vehicleTypeNone')}
            options={vehicleTypes.map((v) => ({ value: v.code, label: v.name }))}
            {...register('vehicle.vehicleTypeCode')}
          />
        </Field>
        {existingId && (
          <Banner tone="warning" role="alert">
            {t('create.exists')}{' '}
            <Link to={`/clients/${existingId}`} onClick={close}>
              {t('create.openExisting')}
            </Link>
          </Banner>
        )}
        {errors.root?.server?.message && (
          <Banner tone="danger" role="alert">
            {errors.root.server.message}
          </Banner>
        )}
      </form>
    </Dialog>
  );
}
