import { useId, useRef, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, type ButtonVariant } from '@/ui';
import { CheckIcon } from '../icons';
import '../deals.css';

export type FormDialogProps = {
  /** `false` — yopilmoqda (chiqish animatsiyasi). Standart `true`. */
  open?: boolean;
  title: string;
  /** Sarlavha ostidagi bir qatorli izoh (maket `.modal-bosh .card-izoh`). */
  description?: string;
  /** Izoh 14 px (maket `.card-izoh.muted`: «Olmadi», «Yangi murojaat»); standart 12.5 px. */
  descriptionMd?: boolean;
  /** Kenglik (px): maket `modal-sm` 420, «Olmadi» 460, «Yangi murojaat» 560. */
  width?: 420 | 460 | 560;
  onClose: () => void;
  /** `handleSubmit(...)` natijasi (Promise): tugaguncha qayta yuborish bloklanadi. */
  onSubmit: (e: FormEvent<HTMLFormElement>) => unknown;
  submitting: boolean;
  /** Fe'l bilan boshlanadigan tugma matni (tarjima qilingan). */
  submitLabel: string;
  submitVariant?: ButtonVariant;
  /** Tasdiqlash tugmasida belgi (maket: «Saqlash», «Murojaatni yopish» — `i-check`). */
  submitIcon?: boolean;
  /** Oyoqda chapda «* — to'ldirish shart» (maket `.ym-majb`). */
  requiredNote?: boolean;
  /**
   * Forma o'zgargan (`formState.isDirty`): Esc, fon, «×» va «Bekor qilish» avval tasdiq so'raydi
   * (`ui/Dialog` `dirty`). Muvaffaqiyatli saqlashdan keyin `onClose` tasdiqsiz chaqiriladi.
   */
  dirty?: boolean;
  /** Server xatosi (maydonga tegishli bo'lmagan) — oyna ochiq qoladi (F.5.5 jadvali). */
  rootError?: ReactNode;
  children: ReactNode;
};

/** Amal oynasi: forma + «Bekor qilish» / amal tugmasi (band holati bilan). */
export function FormDialog(p: FormDialogProps) {
  const { t } = useTranslation('common');
  const { t: td } = useTranslation('deals');
  const formId = useId();
  // Bir tick ichida ikki marta yuborishdan himoya: `isSubmitting` (tugma band) keyingi renderda
  // keladi, shu oraliqda ikkinchi `submit` hodisasi ikkinchi so'rovni yuborardi.
  const inFlight = useRef(false);
  // «Bekor qilish» ham Esc/«×» kabi `Dialog` yo'lidan o'tadi (dirty bo'lsa tasdiq).
  const closeRef = useRef<(() => void) | null>(null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    if (inFlight.current || p.submitting) {
      e.preventDefault();
      return;
    }
    inFlight.current = true;
    void Promise.resolve(p.onSubmit(e)).finally(() => {
      inFlight.current = false;
    });
  };
  return (
    <Dialog
      open={p.open ?? true}
      onClose={p.onClose}
      title={p.title}
      description={
        p.description && p.descriptionMd ? (
          <span className="deal-dialog-desc-md">{p.description}</span>
        ) : (
          p.description
        )
      }
      {...(p.width ? { width: p.width } : {})}
      dirty={p.dirty ?? false}
      closeRef={closeRef}
      footer={
        <>
          {p.requiredNote && (
            <span className="deal-form-required">
              <span aria-hidden="true">*</span> {td('form.requiredNote')}
            </span>
          )}
          <Button onClick={() => closeRef.current?.()}>{t('cancel')}</Button>
          <Button
            type="submit"
            form={formId}
            variant={p.submitVariant ?? 'primary'}
            loading={p.submitting}
          >
            {p.submitIcon && <CheckIcon />}
            {p.submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="deal-form">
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
