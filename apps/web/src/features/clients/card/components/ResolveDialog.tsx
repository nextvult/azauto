import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { Button, Dialog, Field, Select, Textarea, type SelectOption } from '@/ui';

const COMMENT_MAX = 1000;

export type ResolveDialogProps<R extends string> = {
  title: string;
  options: readonly SelectOption[];
  /** `OTHER` tanlansa izoh majburiy (backend: `comment REQUIRED`). */
  pending: boolean;
  error: unknown;
  onSubmit: (body: { resolution: R; comment?: string }) => void;
  onClose: () => void;
  /** `false` — yopilmoqda (chiqish animatsiyasi). Standart `true`. */
  open?: boolean;
};

/** Shikoyat va tovar so'rovini yopish oynasi (1.12): natija + izoh («Boshqa» da majburiy). */
export function ResolveDialog<R extends string>({
  title,
  options,
  pending,
  error,
  onSubmit,
  onClose,
  open = true,
}: ResolveDialogProps<R>) {
  const { t } = useTranslation(['clientCard', 'common']);
  const [resolution, setResolution] = useState('');
  const [comment, setComment] = useState('');
  const [errors, setErrors] = useState<{ resolution?: string; comment?: string }>({});
  const closeRef = useRef<(() => void) | null>(null);

  const submit = () => {
    const text = comment.trim();
    const next: typeof errors = {};
    if (!resolution) next.resolution = t('validation.required');
    if (resolution === 'OTHER' && !text) next.comment = t('validation.required');
    if (text.length > COMMENT_MAX) next.comment = t('validation.tooLong');
    setErrors(next);
    if (Object.keys(next).length) return;
    onSubmit({ resolution: resolution as R, ...(text ? { comment: text } : {}) });
  };
  const serverComment =
    isApiError(error) && error.code === 'VALIDATION_ERROR' ? errorMessage(error) : undefined;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      dirty={resolution !== '' || comment.trim() !== ''}
      closeRef={closeRef}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button variant="primary" loading={pending} onClick={submit}>
            {t('resolve.submit')}
          </Button>
        </>
      }
    >
      <Field label={t('resolve.resolution')} error={errors.resolution} required>
        <Select
          value={resolution}
          placeholder={t('field.notSelected')}
          options={options}
          onChange={(e) => {
            setResolution(e.target.value);
            setErrors({});
          }}
        />
      </Field>
      <Field
        label={t('resolve.comment')}
        error={errors.comment ?? serverComment}
        required={resolution === 'OTHER'}
      >
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} />
      </Field>
      {error !== null && error !== undefined && !serverComment && (
        <div role="alert" className="client-card__error">
          {errorMessage(error)}
        </div>
      )}
    </Dialog>
  );
}
