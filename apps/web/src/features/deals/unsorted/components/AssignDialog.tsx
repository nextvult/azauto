import { zodResolver } from '@hookform/resolvers/zod';
import { useId, useMemo, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { Banner, Button, Dialog, ErrorState, Field, Select, Textarea, toast } from '@/ui';
import { useAssignableStaff, useAssignClients } from '../queries';
import { assignForm, type AssignFormInput, type AssignFormValues } from '../schemas';

export type AssignDialogProps = {
  /** Tanlangan qatorlarning mijoz id'lari (takrorsiz). */
  clientIds: readonly string[];
  onClose: () => void;
  /** Muvaffaqiyatdan keyin (tanlovni tozalash uchun). */
  onDone: () => void;
  /** `false` — yopilmoqda (chiqish animatsiyasi). Standart `true`. */
  open?: boolean;
};

/**
 * «Xodimga berish…» (F.8.6, `clients.assign`): xodim tanlanadi, sabab majburiy (1–500).
 * Server xatosi (`CLIENT_OWNER_INVALID` va h.k.) oynada qoladi; tanlov va sabab yo'qolmaydi.
 */
export function AssignDialog({ clientIds, onClose, onDone, open = true }: AssignDialogProps) {
  const { t } = useTranslation(['dealsUnsorted', 'common', 'shell']);
  const formId = useId();
  const staff = useAssignableStaff(true);
  const assign = useAssignClients();
  const form = useForm<AssignFormInput, unknown, AssignFormValues>({
    resolver: zodResolver(assignForm),
    defaultValues: { ownerId: '', reason: '' },
  });
  const { errors, isDirty } = form.formState;
  // «Bekor qilish» Esc/«×» bilan bir yo'ldan: o'zgarish bo'lsa tasdiq (`ui/Dialog` `dirty`).
  const closeRef = useRef<(() => void) | null>(null);

  const options = useMemo(
    () =>
      (staff.data ?? []).map((u) => ({
        value: u.id,
        label: `${u.name} — ${t(`shell:roles.${u.role}`, { defaultValue: u.role })}`,
      })),
    [staff.data, t],
  );

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      const res = await assign.mutateAsync({
        clientIds: [...clientIds],
        ownerId: v.ownerId,
        reason: v.reason,
      });
      if (res.updated > 0) toast.success(t('assign.success', { n: res.updated }));
      else toast.info(t('assign.nothing'));
      onDone();
    } catch (e) {
      if (mapFieldErrors(e, form.setError)) return;
      form.setError('root.server', { type: 'server', message: errorMessage(e) });
    }
  });

  const rootError = errors.root?.server?.message;
  const submitting = form.formState.isSubmitting;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('assign.title')}
      dirty={isDirty}
      closeRef={closeRef}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={submitting}
            disabled={staff.isPending || staff.isError}
          >
            {t('assign.submit')}
          </Button>
        </>
      }
    >
      <p>{t('assign.selected', { n: clientIds.length })}</p>
      {staff.isError ? (
        <ErrorState
          message={errorMessage(staff.error)}
          requestId={isApiError(staff.error) ? staff.error.requestId : undefined}
          onRetry={() => void staff.refetch()}
        />
      ) : (
        <form id={formId} onSubmit={(e) => void onSubmit(e)} noValidate className="unsorted-assign">
          <Field
            label={t('assign.staff')}
            error={errors.ownerId ? t('assign.validation.ownerId') : undefined}
            required
          >
            {/* Ro'yxat kelguncha forma joyida (oyna balandligi sakramaydi), tanlagich band. */}
            <Select
              {...form.register('ownerId')}
              options={options}
              disabled={staff.isPending}
              aria-busy={staff.isPending || undefined}
              placeholder={
                staff.isPending ? t('assign.staffLoading') : t('assign.staffPlaceholder')
              }
            />
          </Field>
          <Field
            label={t('assign.reason')}
            hint={t('assign.reasonHint')}
            error={errors.reason ? t('assign.validation.reason') : undefined}
            required
          >
            <Textarea {...form.register('reason')} rows={3} maxLength={600} />
          </Field>
          {rootError && (
            <Banner tone="danger" role="alert">
              {rootError}
            </Banner>
          )}
        </form>
      )}
    </Dialog>
  );
}
