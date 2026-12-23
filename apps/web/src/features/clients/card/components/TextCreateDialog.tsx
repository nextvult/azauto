import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Button, Dialog, Field, Textarea } from '@/ui';

export type TextCreateDialogProps = {
  title: string;
  /** Sarlavha ostidagi izoh (maket `.modal-bosh .card-izoh`). */
  description?: string;
  label: string;
  max: number;
  pending: boolean;
  error: unknown;
  /** Qo'shimcha maydonlar (masalan, mashina tanlash). */
  children?: ReactNode;
  onSubmit: (text: string) => void;
  onClose: () => void;
  /** `false` — yopilmoqda (chiqish animatsiyasi). Standart `true`. */
  open?: boolean;
};

/** Matnli yozuv yaratish oynasi (shikoyat, tovar so'rovi): aniq tugma bilan (F.11.1). */
export function TextCreateDialog({
  title,
  description,
  label,
  max,
  pending,
  error,
  children,
  onSubmit,
  onClose,
  open = true,
}: TextCreateDialogProps) {
  const { t } = useTranslation(['clientCard', 'common']);
  const [text, setText] = useState('');
  const [local, setLocal] = useState<string | undefined>();
  const closeRef = useRef<(() => void) | null>(null);

  const submit = () => {
    const v = text.trim();
    if (!v) return setLocal(t('validation.required'));
    if (v.length > max) return setLocal(t('validation.tooLong'));
    setLocal(undefined);
    onSubmit(v);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      dirty={text.trim() !== ''}
      closeRef={closeRef}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button variant="primary" loading={pending} onClick={submit}>
            {t('common:save')}
          </Button>
        </>
      }
    >
      <Field label={label} error={local} required>
        <Textarea value={text} maxLength={max} onChange={(e) => setText(e.target.value)} />
      </Field>
      {children}
      {error !== null && error !== undefined && (
        <div role="alert" className="client-card__error">
          {errorMessage(error)}
        </div>
      )}
    </Dialog>
  );
}
