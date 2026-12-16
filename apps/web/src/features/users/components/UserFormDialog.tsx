import { LOCALES, PASSWORD_MIN } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Checkbox, Dialog, Field, Input, Select } from '@/ui';
import type { StaffUser } from '../schemas';
import { useStaffForm, type StaffFormResult } from '../useStaffForm';

export type UserFormDialogProps = {
  /** `false` — yopilmoqda (chiqish animatsiyasi); standart `true`. */
  open?: boolean;
  /** `null` — yangi xodim. */
  user: StaffUser | null;
  onClose: () => void;
  onDone: (r: StaffFormResult) => void;
};

/** Manba 4.11: «Yangi xodim» / «Tahrirlash: login» oynasi. */
export function UserFormDialog({ open = true, user, onClose, onDone }: UserFormDialogProps) {
  const { t } = useTranslation(['users', 'common']);
  const f = useStaffForm({ user, onDone });
  const { register } = f.form;
  const formId = user ? `user-form-${user.id}` : 'user-form-new';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dismissOnOverlay={false}
      title={user ? t('form.editTitle', { login: user.login }) : t('form.createTitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:cancel')}</Button>
          <Button type="submit" form={formId} variant="primary" loading={f.submitting}>
            {t('common:save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="users-form" noValidate onSubmit={(e) => void f.onSubmit(e)}>
        {f.rootError && (
          <Banner tone="danger" role="alert">
            {f.rootError}
          </Banner>
        )}
        <Field
          label={t('form.login')}
          error={f.fieldError('login')}
          hint={t('form.loginHint')}
          required
        >
          <Input autoComplete="off" {...register('login')} />
        </Field>
        <Field label={t('form.name')} error={f.fieldError('name')} required>
          <Input autoComplete="off" {...register('name')} />
        </Field>
        <Field label={t('form.role')} error={f.fieldError('role')} required>
          <Select
            options={f.roleOptions}
            placeholder={t('form.rolePlaceholder')}
            {...register('role')}
          />
        </Field>
        <Field label={t('form.phone')} error={f.fieldError('phone')}>
          <Input type="tel" placeholder={t('form.phonePlaceholder')} {...register('phone')} />
        </Field>
        <Field label={t('form.extension')} error={f.fieldError('extension')}>
          <Input autoComplete="off" {...register('extension')} />
        </Field>
        <Field label={t('form.locale')} error={f.fieldError('locale')}>
          <Select
            options={LOCALES.map((l) => ({ value: l, label: t(`form.locales.${l}`) }))}
            {...register('locale')}
          />
        </Field>
        <div className="users-form__password">
          <Field
            label={t('form.password')}
            error={f.fieldError('password')}
            hint={user ? t('form.passwordHintEdit') : t('form.passwordHint', { min: PASSWORD_MIN })}
            required={!user}
          >
            <Input
              type={f.passwordVisible ? 'text' : 'password'}
              autoComplete="new-password"
              {...register('password')}
            />
          </Field>
          <div className="users-form__password-actions">
            <Button
              data-size="sm"
              onClick={f.togglePasswordVisible}
              aria-pressed={f.passwordVisible}
            >
              {f.passwordVisible ? t('form.hidePassword') : t('form.showPassword')}
            </Button>
            <Button data-size="sm" onClick={f.fillGeneratedPassword}>
              {t('form.generatePassword')}
            </Button>
          </div>
        </div>
        {user && <Checkbox label={t('form.isActive')} {...register('isActive')} />}
      </form>
    </Dialog>
  );
}
