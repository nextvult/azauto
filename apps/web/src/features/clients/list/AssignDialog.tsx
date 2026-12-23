import { zodResolver } from '@hookform/resolvers/zod';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { Banner, Button, Dialog, Field, Select, Spinner, Textarea } from '@/ui';
import { canOwnInSegment, useAssignClients, useClientStaff } from './queries';

// 1.9.7 / manba 5.2: «Mas'ulni o'zgartirish» (`clients.assign`). Tana `clientAssignBody`:
// `ownerId` (xodim yoki `null` — mas'ulsiz), `reason` majburiy (1–500).

/** Select'da «mas'ulsiz» qiymati (`ownerId: null`). */
const NO_OWNER = '__none__';

const formSchema = z.object({
  ownerId: z.string().min(1, 'validation.required'),
  reason: z.string().trim().min(1, 'validation.required').max(500, 'validation.tooLong'),
});
type FormValues = z.infer<typeof formSchema>;

export type AssignDialogProps = {
  open: boolean;
  clientIds: readonly string[];
  onClose: () => void;
  onDone: (updated: number) => void;
};

export function AssignDialog({ open, clientIds, onClose, onDone }: AssignDialogProps) {
  const { t } = useTranslation('clients');
  const segment = useSegment();
  const staff = useClientStaff(open);
  const assign = useAssignClients();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { ownerId: '', reason: '' },
  });
  const { register, handleSubmit, formState, setError, reset } = form;
  const closeRef = useRef<(() => void) | null>(null);

  const close = () => {
    reset();
    assign.reset();
    onClose();
  };

  const options = [
    { value: NO_OWNER, label: t('assign.none') },
    ...(staff.data ?? [])
      .filter((u) => u.isActive && canOwnInSegment(u.role, segment))
      .map((u) => ({ value: u.id, label: u.name })),
  ];

  const submit = handleSubmit((v) => {
    assign.mutate(
      {
        clientIds: [...clientIds],
        ownerId: v.ownerId === NO_OWNER ? null : v.ownerId,
        reason: v.reason.trim(),
      },
      {
        onSuccess: (r) => {
          reset();
          onDone(r.updated);
        },
        onError: (e) => {
          if (isApiError(e) && e.code === 'CLIENT_OWNER_INVALID') {
            setError('ownerId', { type: 'server', message: errorMessage(e) });
            return;
          }
          if (mapFieldErrors(e, setError)) return;
          setError('root.server', { type: 'server', message: errorMessage(e) });
        },
      },
    );
  });

  const msg = (m: string | undefined) =>
    m === undefined ? undefined : m.startsWith('validation.') ? t(m) : m;

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('assign.title', { count: clientIds.length })}
      dirty={formState.isDirty}
      closeRef={closeRef}
      footer={
        <>
          <Button variant="secondary" onClick={() => closeRef.current?.()}>
            {t('common:cancel')}
          </Button>
          <Button type="submit" form="clients-assign-form" loading={assign.isPending}>
            {t('assign.submit')}
          </Button>
        </>
      }
    >
      <form
        id="clients-assign-form"
        className="clients-form"
        noValidate
        onSubmit={(e) => void submit(e)}
      >
        {staff.isPending ? (
          <Spinner label={t('assign.loadingStaff')} />
        ) : staff.isError ? (
          <Banner tone="danger" role="alert">
            {errorMessage(staff.error)}
          </Banner>
        ) : (
          <Field label={t('assign.owner')} required error={msg(formState.errors.ownerId?.message)}>
            <Select
              placeholder={t('assign.ownerPlaceholder')}
              options={options}
              {...register('ownerId')}
            />
          </Field>
        )}
        <Field
          label={t('assign.reason')}
          required
          hint={t('assign.reasonHint')}
          error={msg(formState.errors.reason?.message)}
        >
          <Textarea rows={3} maxLength={500} {...register('reason')} />
        </Field>
        {formState.errors.root?.server?.message && (
          <Banner tone="danger" role="alert">
            {formState.errors.root.server.message}
          </Banner>
        )}
      </form>
    </Dialog>
  );
}
