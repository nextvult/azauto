import type { Role } from '@azauto/shared';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Dialog, Field, Input, Select } from '@/ui';
import { useStaffDialogForm } from '../form';
import { Ico } from '../icons';
import type { StaffMember } from '../types';

/** Usta va kuryer CRM'ga kirmaydi — faqat Telegram bot (maket banneri). */
const BOT_ONLY: Record<Role, boolean> = {
  ADMIN: false,
  OPERATOR: false,
  WHOLESALE_MANAGER: false,
  MASTER: true,
  COURIER: true,
};

type Props = {
  /** `null` — yangi xodim. */
  user: StaffMember | null;
  onClose: () => void;
  onDone: (created: boolean) => void;
  /** `false` — yopilmoqda (chiqish animatsiyasi). Standart `true`. */
  open?: boolean;
};

/** Maket «Yangi xodim» / «Tahrirlash: login» oynasi — haqiqiy `POST/PATCH /users`. */
export function StaffDialog({ user, onClose, onDone, open = true }: Props) {
  const { t } = useTranslation('staff');
  const f = useStaffDialogForm(user, () => onDone(!user));
  const { register, watch } = f.form;
  const role = watch('role');
  const formId = user ? `st-form-${user.id}` : 'st-form-new';
  const closeRef = useRef<(() => void) | null>(null);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      dirty={f.form.formState.isDirty}
      closeRef={closeRef}
      width={600}
      title={user ? t('dialog.editTitle', { login: user.login }) : t('dialog.createTitle')}
      description={t('dialog.description')}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('dialog.cancel')}
          </Button>
          <Button type="submit" form={formId} variant="primary" loading={f.submitting}>
            {t('dialog.save')}
          </Button>
        </>
      }
    >
      <form id={formId} className="st-xm" noValidate onSubmit={(e) => void f.onSubmit(e)}>
        {f.rootError && (
          <div className="st-wide">
            <Banner tone="danger" role="alert">
              {f.rootError}
            </Banner>
          </div>
        )}
        <div className="st-xm__group">
          <Ico name="foydalanuvchi" />
          {t('dialog.about')}
        </div>
        <Field
          label={t('dialog.name')}
          error={f.fieldError('name')}
          hint={t('dialog.nameHint')}
          required
        >
          <Input
            autoComplete="off"
            placeholder={t('dialog.namePlaceholder')}
            {...register('name')}
          />
        </Field>
        <Field label={t('dialog.role')} error={f.fieldError('role')} required>
          <Select options={f.roleOptions} {...register('role')} />
        </Field>
        <Field
          label={t('dialog.extension')}
          error={f.fieldError('extension')}
          hint={t('dialog.extensionHint')}
        >
          <Input
            className="st-numin"
            inputMode="numeric"
            placeholder="101"
            autoComplete="off"
            {...register('extension')}
          />
        </Field>
        <Field label={t('dialog.status')} hint={t('dialog.statusHint')} required>
          <Select
            options={[
              { value: 'active', label: t('dialog.active') },
              { value: 'inactive', label: t('dialog.inactive') },
            ]}
            {...register('status')}
          />
        </Field>
        <div className="st-wide">
          <Field
            label={t('dialog.phone')}
            error={f.fieldError('phone')}
            hint={t('dialog.phoneHint')}
          >
            <Input type="tel" placeholder="+998901234567" {...register('phone')} />
          </Field>
        </div>
        {BOT_ONLY[role] && (
          <div className="st-wide st-xm__banner">
            <Ico name="telegram" />
            <span>{t('dialog.botBanner')}</span>
          </div>
        )}
        <div className="st-xm__group">
          <Ico name="kalit" />
          {t('dialog.access')}
        </div>
        <div className="st-wide">
          <Field
            label={t('dialog.login')}
            error={f.fieldError('login')}
            hint={t('dialog.loginHint')}
            required
          >
            <Input
              autoComplete="off"
              placeholder={t('dialog.loginPlaceholder')}
              {...register('login')}
            />
          </Field>
        </div>
        <div className="st-wide">
          <Field
            label={t('dialog.password')}
            error={f.fieldError('password')}
            hint={t('dialog.passwordHint')}
            required={!user}
          >
            {(control) => (
              <div className="st-xm__pass">
                <Input
                  {...control}
                  type={f.passwordShown ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={user ? t('dialog.passwordKeep') : t('dialog.passwordMin')}
                  {...register('password')}
                />
                <Button onClick={f.generate}>
                  <Ico name="kalit" />
                  {t('dialog.generate')}
                </Button>
              </div>
            )}
          </Field>
        </div>
      </form>
    </Dialog>
  );
}
