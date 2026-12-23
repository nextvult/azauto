import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordBody, PASSWORD_MIN, passwordField } from '@azauto/shared';
import { type ReactNode, useEffect, useState } from 'react';
import { type FieldError, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { z } from 'zod';
import { errorMessage, isApiError, mapFieldErrors } from '@/api/errors';
import { Banner, Field, toast } from '@/ui';
import type { useChangePasswordMutation } from './api';
import { Icon } from './icons';
import { PasswordInput } from './PasswordInput';

/**
 * Parol almashtirish (manba 1.4, F.4.10). Mijoz tomonida: hammasi majburiy, yangi parol ≥ 8,
 * takror mos kelishi. Serverdan: `AUTH_CURRENT_PASSWORD_WRONG`, `AUTH_PASSWORDS_MISMATCH`,
 * `VALIDATION_ERROR`. Muvaffaqiyatda joriy qurilma ishlashda davom etadi (token `changePassword` da),
 * boshqa qurilmalar `session.revoked` oladi (server).
 */

const MISMATCH = 'AUTH_PASSWORDS_MISMATCH';

const changePasswordForm = changePasswordBody
  .extend({
    newPassword: passwordField,
    newPasswordConfirm: changePasswordBody.shape.newPasswordConfirm.min(1),
  })
  .refine((v) => v.newPassword === v.newPasswordConfirm, {
    path: ['newPasswordConfirm'],
    error: MISMATCH,
  });
type ChangePasswordForm = z.infer<typeof changePasswordForm>;

const EMPTY: ChangePasswordForm = { currentPassword: '', newPassword: '', newPasswordConfirm: '' };

/** Forma tugmasi oyna oyog'ida (`<Button form={CHANGE_PASSWORD_FORM_ID}>`, maket `#modal-akkaunt`). */
export const CHANGE_PASSWORD_FORM_ID = 'account-password-form';

export function ChangePasswordForm(props: {
  mutation: ReturnType<typeof useChangePasswordMutation>;
  /** Saqlanmagan kiritish bormi (oyna yopilishida tasdiq so'rash uchun). */
  onDirtyChange?: (dirty: boolean) => void;
}): ReactNode {
  const { t } = useTranslation(['account', 'common', 'errors']);
  const { mutation, onDirtyChange } = props;
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isDirty },
  } = useForm<ChangePasswordForm>({
    resolver: zodResolver(changePasswordForm),
    defaultValues: EMPTY,
  });
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const fieldError = (
    name: keyof ChangePasswordForm,
    e: FieldError | undefined,
  ): string | undefined => {
    if (!e) return undefined;
    if (e.type === 'server') return e.message;
    if (e.message === MISMATCH) return t(`errors:${MISMATCH}`);
    if (e.type === 'too_small') {
      // Manba 1.4: «Yangi parol kamida 8 belgi bo'lsin»; boshqa maydonlar bo'sh — «Majburiy».
      return name === 'newPassword'
        ? t('account:password.tooShort', { min: PASSWORD_MIN })
        : t('common:required');
    }
    return t('errors:VALIDATION_ERROR');
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await mutation.mutateAsync(values);
      reset(EMPTY);
      toast.success(t('account:password.changed'));
    } catch (e) {
      if (isApiError(e) && e.code === 'AUTH_CURRENT_PASSWORD_WRONG') {
        setError(
          'currentPassword',
          { type: 'server', message: errorMessage(e) },
          { shouldFocus: true },
        );
        return;
      }
      if (isApiError(e) && e.code === MISMATCH) {
        setError('newPasswordConfirm', { type: 'server', message: errorMessage(e) });
        return;
      }
      if (mapFieldErrors(e, setError)) return;
      setFormError(errorMessage(e));
    }
  });

  return (
    <form
      id={CHANGE_PASSWORD_FORM_ID}
      className="account-password"
      noValidate
      onSubmit={(e) => void onSubmit(e)}
      aria-label={t('account:password.title')}
    >
      {formError && (
        <Banner tone="danger" role="alert">
          {formError}
        </Banner>
      )}
      {errors.root?.server?.message && (
        <Banner tone="danger" role="alert">
          {errors.root.server.message}
        </Banner>
      )}
      <Field
        label={t('account:password.current')}
        error={fieldError('currentPassword', errors.currentPassword)}
        required
      >
        {(control) => (
          <PasswordInput
            {...control}
            {...register('currentPassword')}
            autoComplete="current-password"
          />
        )}
      </Field>
      <Field
        label={t('account:password.new')}
        error={fieldError('newPassword', errors.newPassword)}
        hint={t('account:password.hint', { min: PASSWORD_MIN })}
        required
      >
        {(control) => (
          <PasswordInput {...control} {...register('newPassword')} autoComplete="new-password" />
        )}
      </Field>
      <Field
        label={t('account:password.confirm')}
        error={fieldError('newPasswordConfirm', errors.newPasswordConfirm)}
        required
      >
        {(control) => (
          <PasswordInput
            {...control}
            {...register('newPasswordConfirm')}
            autoComplete="new-password"
          />
        )}
      </Field>
      <p className="account-note">
        <Icon name="info" size={15} />
        <span>{t('account:password.note')}</span>
      </p>
    </form>
  );
}
