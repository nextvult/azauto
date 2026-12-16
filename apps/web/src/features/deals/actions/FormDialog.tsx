import { useId, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, type ButtonVariant } from '@/ui';
import '../deals.css';

export type FormDialogProps = {
  title: string;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  submitting: boolean;
  /** Fe'l bilan boshlanadigan tugma matni (tarjima qilingan). */
  submitLabel: string;
  submitVariant?: ButtonVariant;
  /** Server xatosi (maydonga tegishli bo'lmagan) — oyna ochiq qoladi (F.5.5 jadvali). */
  rootError?: ReactNode;
  children: ReactNode;
};

/** Amal oynasi: forma + «Bekor qilish» / amal tugmasi (band holati bilan). */
export function FormDialog(p: FormDialogProps) {
  const { t } = useTranslation('common');
  const formId = useId();
  return (
    <Dialog
      open
      onClose={p.onClose}
      title={p.title}
      dismissOnOverlay={false}
      footer={
        <>
          <Button onClick={p.onClose}>{t('cancel')}</Button>
          <Button
            type="submit"
            form={formId}
            variant={p.submitVariant ?? 'primary'}
            loading={p.submitting}
          >
            {p.submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={p.onSubmit} className="deal-form">
        {p.rootError && (
          <div role="alert" className="deal-form-error">
            {p.rootError}
          </div>
        )}
        {p.children}
      </form>
    </Dialog>
  );
}
