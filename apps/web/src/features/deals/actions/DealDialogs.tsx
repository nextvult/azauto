import { zodResolver } from '@hookform/resolvers/zod';
import { dealReopenBody, SPAM_REASONS } from '@azauto/shared';
import { useId, useMemo } from 'react';
import {
  useForm,
  useWatch,
  type FieldValues,
  type UseFormRegisterReturn,
  type UseFormSetError,
} from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { errorMessage, mapFieldErrors } from '@/api/errors';
import { Field, Input, Textarea, toast } from '@/ui';
import type { SpamReason } from '../api';
import type { DealCard } from '../types';
import { InfoIcon } from '../icons';
import { FormDialog } from './FormDialog';
import {
  amountFormSchema,
  loseFormSchema,
  TEXT_LIMITS,
  type AmountFormInput,
  type AmountFormValues,
  type LostReason,
  type LoseValues,
} from './forms';
import {
  useLoseDeal,
  usePatchDealAmount,
  useReopenDeal,
  useSpamDeal,
  useWinDeal,
} from './mutations';

// F.8.5: yopish amallari (`win`, `lose`, `spam`, `reopen`) va summa — oyna orqali, optimistic
// emas (F.5.5). Server xatosi oynada ko'rinadi, oyna ochiq qoladi (qayta urinish mumkin).

export type DealDialogProps = {
  card: DealCard;
  onClose: () => void;
  /** `false` — chiqish animatsiyasi (chaqiruvchi `usePresenceValue` bilan ushlab turadi). */
  open?: boolean;
};

/** Maydon xatosi → maydonga; qolgani (409 `CONFLICT`, `DEAL_*`) → oyna tepasiga. */
function applyServerError<T extends FieldValues>(e: unknown, setError: UseFormSetError<T>) {
  if (mapFieldErrors(e, setError)) return;
  setError('root.server', { type: 'server', message: errorMessage(e) });
}

/**
 * Mijoz tekshiruvi xatosi: `<ns>.validation.<maydon>`; server matni o'zi. Chegaradan uzun matn
 * (`too_big`) uchun alohida `<maydon>TooLong` kaliti bo'lsa o'sha (aks holda «majburiy» deb
 * noto'g'ri xabar chiqardi).
 */
function useFieldError() {
  const { t, i18n } = useTranslation('deals');
  return (
    form: string,
    field: string,
    err: { type?: string; message?: string } | undefined,
  ): string | undefined => {
    if (!err) return undefined;
    if (err.type === 'server' && err.message) return err.message;
    const tooLong = `${form}.validation.${field}TooLong`;
    if (err.type === 'too_big' && i18n.exists(tooLong, { ns: 'deals' })) return t(tooLong);
    return t(`${form}.validation.${field}`);
  };
}

/**
 * Sabab tanlovi radio ro'yxat ko'rinishida (maket `#modal-olmadi .ol-sabab`; spam — `label.check`).
 * `fieldset` + `legend`: guruh nomi ekran o'qish moslamasiga ham o'qiladi.
 */
function ReasonRadios(p: {
  legend: string;
  required?: boolean;
  /** Spam oynasi: oddiy belgilash qatorlari (maket `label.check`), fonsiz. */
  compact?: boolean;
  error: string | undefined;
  options: Array<{ value: string; label: string }>;
  inputProps: UseFormRegisterReturn;
}) {
  const id = useId();
  return (
    <fieldset
      className="deal-reasons"
      data-compact={p.compact || undefined}
      aria-describedby={p.error ? `${id}-error` : undefined}
    >
      <legend>
        {p.legend}
        {p.required && <span aria-hidden="true">*</span>}
      </legend>
      <div className="deal-reasons__list">
        {p.options.map((o) => (
          <label key={o.value} className="deal-reason">
            <input
              type="radio"
              value={o.value}
              aria-invalid={p.error ? true : undefined}
              {...(p.required ? { 'aria-required': true } : {})}
              {...p.inputProps}
            />
            {o.label}
          </label>
        ))}
      </div>
      {p.error && (
        <div id={`${id}-error`} className="ui-field-error" role="alert">
          {p.error}
        </div>
      )}
    </fieldset>
  );
}

// --- Sotildi (1.7.2) ---

export function WinDialog({ card, onClose, open = true }: DealDialogProps) {
  const { t } = useTranslation('deals');
  const fieldError = useFieldError();
  const win = useWinDeal();
  const form = useForm<AmountFormInput, unknown, AmountFormValues>({
    resolver: zodResolver(amountFormSchema),
    defaultValues: { amount: card.amount ?? '' },
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await win.mutateAsync({
        dealId: card.dealId,
        version: card.version,
        ...(v.amount ? { amount: v.amount } : {}),
      });
      toast.success(t('win.done', { name: card.clientName }));
      onClose();
    } catch (e) {
      applyServerError(e, form.setError);
    }
  });
  return (
    <FormDialog
      open={open}
      title={t('win.title', { name: card.clientName })}
      description={t('win.description')}
      width={420}
      onClose={onClose}
      onSubmit={onSubmit}
      submitting={isSubmitting}
      dirty={isDirty}
      submitLabel={t('win.submit')}
      submitIcon
      rootError={errors.root?.server?.message}
    >
      <Field label={t('win.amount')} error={fieldError('win', 'amount', errors.amount)}>
        <Input inputMode="decimal" autoComplete="off" {...form.register('amount')} />
      </Field>
    </FormDialog>
  );
}

// --- Olmadi (1.7.3) ---

export function LoseDialog({ card, onClose, open = true }: DealDialogProps) {
  const { t } = useTranslation('deals');
  const { locale } = useLocale();
  const fieldError = useFieldError();
  const settings = usePublicSettingsQuery();
  const reasons = useMemo<LostReason[]>(
    () => settings.data?.['deals.lostReasons'] ?? [],
    [settings.data],
  );
  const lose = useLoseDeal();
  const schema = useMemo(() => loseFormSchema(reasons), [reasons]);
  const form = useForm<LoseValues>({
    resolver: zodResolver(schema),
    defaultValues: { reasonCode: '', comment: '', productText: '' },
  });
  const { errors, isSubmitting } = form.formState;
  const [reasonCode, comment, productText] = useWatch({
    control: form.control,
    name: ['reasonCode', 'comment', 'productText'],
  });
  // `isDirty` emas: belgilanmagan radio guruhi brauzerda `null` qaytaradi va ochilishi bilan
  // forma «o'zgargan» bo'lib qolardi. Haqiqiy kiritish bo'yicha hisoblanadi.
  const dirty = Boolean(reasonCode) || comment.trim() !== '' || productText.trim() !== '';
  const reason = reasons.find((r) => r.code === reasonCode);
  const reasonName = (r: LostReason) => (locale === 'ru' && r.nameRu ? r.nameRu : r.nameUz);

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await lose.mutateAsync({
        dealId: card.dealId,
        version: card.version,
        reasonCode: v.reasonCode,
        ...(v.comment ? { comment: v.comment } : {}),
        ...(reason?.requiresProduct && v.productText ? { productText: v.productText } : {}),
      });
      toast.success(t('lose.done', { name: card.clientName }));
      onClose();
    } catch (e) {
      applyServerError(e, form.setError);
    }
  });

  return (
    <FormDialog
      open={open}
      title={t('lose.title', { name: card.clientName })}
      description={t('lose.description')}
      descriptionMd
      width={460}
      onClose={onClose}
      onSubmit={onSubmit}
      submitting={isSubmitting}
      dirty={dirty}
      submitLabel={t('lose.submit')}
      submitIcon
      requiredNote
      rootError={
        errors.root?.server?.message ??
        (settings.isError ? errorMessage(settings.error) : undefined)
      }
    >
      <p className="deal-form-group">
        <InfoIcon />
        {t('lose.group')}
      </p>
      <ReasonRadios
        legend={t('lose.reason')}
        required
        error={fieldError('lose', 'reasonCode', errors.reasonCode)}
        options={reasons.map((r) => ({ value: r.code, label: reasonName(r) }))}
        inputProps={form.register('reasonCode')}
      />
      {reason?.requiresProduct && (
        <Field
          label={t('lose.productText')}
          required
          error={fieldError('lose', 'productText', errors.productText)}
        >
          <Input
            autoComplete="off"
            maxLength={TEXT_LIMITS.productText}
            {...form.register('productText')}
          />
        </Field>
      )}
      <Field
        label={t('lose.comment')}
        required={reason?.requiresComment ?? false}
        error={fieldError('lose', 'comment', errors.comment)}
      >
        <Textarea
          rows={3}
          placeholder={t('lose.commentPlaceholder')}
          maxLength={TEXT_LIMITS.comment}
          {...form.register('comment')}
        />
      </Field>
    </FormDialog>
  );
}

// --- Spam (1.7.4) ---

const spamForm = z.object({
  reason: z.enum(SPAM_REASONS),
  comment: z.string().trim().max(TEXT_LIMITS.comment),
});
type SpamValues = { reason: SpamReason; comment: string };

export function SpamDialog({ card, onClose, open = true }: DealDialogProps) {
  const { t } = useTranslation('deals');
  const fieldError = useFieldError();
  const spam = useSpamDeal();
  const form = useForm<SpamValues>({
    resolver: zodResolver(spamForm),
    defaultValues: { reason: SPAM_REASONS[0], comment: '' },
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await spam.mutateAsync({
        dealId: card.dealId,
        version: card.version,
        reason: v.reason,
        ...(v.comment ? { comment: v.comment } : {}),
      });
      toast.success(t('spam.done', { name: card.clientName }));
      onClose();
    } catch (e) {
      applyServerError(e, form.setError);
    }
  });
  return (
    <FormDialog
      open={open}
      title={t('spam.title', { name: card.clientName })}
      description={t('spam.description')}
      width={420}
      onClose={onClose}
      onSubmit={onSubmit}
      submitting={isSubmitting}
      dirty={isDirty}
      submitLabel={t('spam.submit')}
      submitVariant="danger"
      rootError={errors.root?.server?.message}
    >
      <ReasonRadios
        legend={t('spam.reason')}
        compact
        error={fieldError('spam', 'reason', errors.reason)}
        options={SPAM_REASONS.map((r) => ({ value: r, label: t(`spam.reasons.${r}`) }))}
        inputProps={form.register('reason')}
      />
      <Field label={t('spam.comment')} error={fieldError('spam', 'comment', errors.comment)}>
        <Textarea
          rows={2}
          placeholder={t('spam.commentPlaceholder')}
          maxLength={TEXT_LIMITS.comment}
          {...form.register('comment')}
        />
      </Field>
    </FormDialog>
  );
}

// --- Qayta ochish (1.7.5) ---

const reopenForm = z.object({ reason: dealReopenBody.shape.reason });
type ReopenValues = z.output<typeof reopenForm>;

export function ReopenDialog({ card, onClose, open = true }: DealDialogProps) {
  const { t } = useTranslation('deals');
  const fieldError = useFieldError();
  const reopen = useReopenDeal();
  const form = useForm<ReopenValues>({
    resolver: zodResolver(reopenForm),
    defaultValues: { reason: '' },
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await reopen.mutateAsync({ dealId: card.dealId, version: card.version, reason: v.reason });
      toast.success(t('reopen.done', { name: card.clientName }));
      onClose();
    } catch (e) {
      // `DEAL_ACTIVE_EXISTS` — xato matni oynada, oyna ochiq qoladi (F.5.5 jadvali).
      applyServerError(e, form.setError);
    }
  });
  return (
    <FormDialog
      open={open}
      title={t('reopen.title', { name: card.clientName })}
      width={420}
      onClose={onClose}
      onSubmit={onSubmit}
      submitting={isSubmitting}
      dirty={isDirty}
      submitLabel={t('reopen.submit')}
      rootError={errors.root?.server?.message}
    >
      <Field
        label={t('reopen.reason')}
        required
        error={fieldError('reopen', 'reason', errors.reason)}
      >
        <Textarea rows={3} maxLength={TEXT_LIMITS.reopenReason} {...form.register('reason')} />
      </Field>
    </FormDialog>
  );
}

// --- Summa (1.7.6) ---

export function AmountDialog({ card, onClose, open = true }: DealDialogProps) {
  const { t } = useTranslation('deals');
  const fieldError = useFieldError();
  const patch = usePatchDealAmount();
  const form = useForm<AmountFormInput, unknown, AmountFormValues>({
    resolver: zodResolver(amountFormSchema),
    defaultValues: { amount: card.amount ?? '' },
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const onSubmit = form.handleSubmit(async (v) => {
    try {
      await patch.mutateAsync({
        dealId: card.dealId,
        version: card.version,
        amount: v.amount === '' ? null : v.amount,
      });
      toast.success(t('amount.done'));
      onClose();
    } catch (e) {
      applyServerError(e, form.setError);
    }
  });
  return (
    <FormDialog
      open={open}
      title={t('amount.title', { name: card.clientName })}
      width={420}
      onClose={onClose}
      onSubmit={onSubmit}
      submitting={isSubmitting}
      dirty={isDirty}
      submitLabel={t('amount.submit')}
      submitIcon
      rootError={errors.root?.server?.message}
    >
      <Field
        label={t('amount.amount')}
        hint={t('amount.hint')}
        error={fieldError('amount', 'amount', errors.amount)}
      >
        <Input inputMode="decimal" autoComplete="off" {...form.register('amount')} />
      </Field>
    </FormDialog>
  );
}
