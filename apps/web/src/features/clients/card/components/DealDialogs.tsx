import { moneyField, SPAM_REASONS } from '@azauto/shared';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Button, Dialog, Field, Input, Select, Textarea } from '@/ui';
import type { DealLose, DealReopen, DealSpam, DealWin } from '../api';

// Murojaat yopish/qayta ochish oynalari (1.7.3–1.7.5, 1.9.2). Hammasi optimistic emas (F.5.5).

const TEXT_MAX = 1000;
const PRODUCT_MAX = 500;
const REASON_MAX = 500;

type Base<B> = {
  version: number;
  pending: boolean;
  error: unknown;
  onSubmit: (body: B) => void;
  onClose: () => void;
  /** `false` — yopilmoqda (chiqish animatsiyasi). Standart `true`. */
  open?: boolean;
};

function ActionDialog({
  open = true,
  title,
  description,
  submitLabel,
  pending,
  error,
  onSubmit,
  onClose,
  danger,
  dirty = false,
  children,
}: {
  open?: boolean;
  title: string;
  /** Sarlavha ostidagi izoh (maket `.modal-bosh .card-izoh`). */
  description?: string;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  onSubmit: () => void;
  onClose: () => void;
  danger?: boolean;
  /** Kiritilgan matn bor: Esc / fon / «×» / «Bekor qilish» avval tasdiq so'raydi (ui/Dialog). */
  dirty?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation('common');
  const closeRef = useRef<(() => void) | null>(null);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      dirty={dirty}
      closeRef={closeRef}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('cancel')}</Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={pending} onClick={onSubmit}>
            {submitLabel}
          </Button>
        </>
      }
    >
      {children}
      {error !== null && error !== undefined && (
        <div role="alert" className="client-card__error">
          {errorMessage(error)}
        </div>
      )}
    </Dialog>
  );
}

/** «Sotildi»: summa ixtiyoriy (bo'sh — murojaat summasi qoladi). */
export function WinDialog({ version, pending, error, onSubmit, onClose, open }: Base<DealWin>) {
  const { t } = useTranslation('clientCard');
  const [amount, setAmount] = useState('');
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    const v = amount.trim();
    if (v && !moneyField.safeParse(v).success) return setInvalid(true);
    onSubmit({ version, ...(v ? { amount: v } : {}) });
  };
  return (
    <ActionDialog
      open={open}
      title={t('deal.winTitle')}
      description={t('deal.winHint')}
      submitLabel={t('deal.win')}
      pending={pending}
      error={error}
      onSubmit={submit}
      onClose={onClose}
      dirty={amount.trim() !== ''}
    >
      <Field label={t('deal.wonAmount')} error={invalid ? t('validation.money') : undefined}>
        <Input
          inputMode="decimal"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setInvalid(false);
          }}
        />
      </Field>
    </ActionDialog>
  );
}

/**
 * «Sotilmadi» (1.7.4): sabab sozlamalardan (`deals.lostReasons`); `requiresComment` — izoh,
 * `requiresProduct` — tovar matni majburiy (so'rov yaratiladi).
 */
export function LoseDialog({ version, pending, error, onSubmit, onClose, open }: Base<DealLose>) {
  const { t, i18n } = useTranslation('clientCard');
  const { data: settings } = usePublicSettingsQuery();
  const reasons = settings?.['deals.lostReasons'] ?? [];
  const [reasonCode, setReasonCode] = useState('');
  const [comment, setComment] = useState('');
  const [productText, setProductText] = useState('');
  const [errors, setErrors] = useState<{ reason?: string; comment?: string; product?: string }>({});
  const reason = reasons.find((r) => r.code === reasonCode);
  const name = (r: (typeof reasons)[number]) =>
    i18n.resolvedLanguage === 'ru' && r.nameRu ? r.nameRu : r.nameUz;

  const submit = () => {
    const c = comment.trim();
    const p = productText.trim();
    const next: typeof errors = {};
    if (!reason) next.reason = t('validation.required');
    if (reason?.requiresComment && !c) next.comment = t('validation.required');
    if (reason?.requiresProduct && !p) next.product = t('validation.required');
    if (c.length > TEXT_MAX) next.comment = t('validation.tooLong');
    if (p.length > PRODUCT_MAX) next.product = t('validation.tooLong');
    setErrors(next);
    if (Object.keys(next).length) return;
    onSubmit({
      reasonCode,
      version,
      ...(c ? { comment: c } : {}),
      ...(p && reason?.requiresProduct ? { productText: p } : {}),
    });
  };

  return (
    <ActionDialog
      open={open}
      title={t('deal.loseTitle')}
      description={t('deal.loseWarning')}
      submitLabel={t('deal.lose')}
      pending={pending}
      error={error}
      onSubmit={submit}
      onClose={onClose}
      danger
      dirty={reasonCode !== '' || comment.trim() !== '' || productText.trim() !== ''}
    >
      <Field label={t('deal.lostReason')} error={errors.reason} required>
        <Select
          value={reasonCode}
          placeholder={t('field.notSelected')}
          options={reasons.map((r) => ({ value: r.code, label: name(r) }))}
          onChange={(e) => {
            setReasonCode(e.target.value);
            setErrors({});
          }}
        />
      </Field>
      {reason?.requiresProduct && (
        <Field label={t('deal.productText')} error={errors.product} required>
          <Input value={productText} onChange={(e) => setProductText(e.target.value)} />
        </Field>
      )}
      <Field
        label={t('deal.comment')}
        error={errors.comment}
        required={reason?.requiresComment ?? false}
      >
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} />
      </Field>
    </ActionDialog>
  );
}

/** «Spam» (1.7.5): sabab — reklama yoki adashib yozgan. */
export function SpamDialog({ version, pending, error, onSubmit, onClose, open }: Base<DealSpam>) {
  const { t } = useTranslation('clientCard');
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    if (!reason) return setInvalid(true);
    const c = comment.trim().slice(0, TEXT_MAX);
    onSubmit({ reason: reason as DealSpam['reason'], version, ...(c ? { comment: c } : {}) });
  };
  return (
    <ActionDialog
      open={open}
      title={t('deal.spamTitle')}
      description={t('deal.spamHint')}
      submitLabel={t('deal.spam')}
      pending={pending}
      error={error}
      onSubmit={submit}
      onClose={onClose}
      danger
      dirty={reason !== '' || comment.trim() !== ''}
    >
      <Field
        label={t('deal.spamReason')}
        error={invalid ? t('validation.required') : undefined}
        required
      >
        <Select
          value={reason}
          placeholder={t('field.notSelected')}
          options={SPAM_REASONS.map((r) => ({ value: r, label: t(`deal.spamReasons.${r}`) }))}
          onChange={(e) => {
            setReason(e.target.value);
            setInvalid(false);
          }}
        />
      </Field>
      <Field label={t('deal.comment')}>
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} />
      </Field>
    </ActionDialog>
  );
}

/** Qayta ochish (1.9.2): sabab majburiy; boshqa faol murojaat bo'lsa `DEAL_ACTIVE_EXISTS`. */
export function ReopenDialog({
  version,
  pending,
  error,
  onSubmit,
  onClose,
  open,
}: Base<DealReopen>) {
  const { t } = useTranslation('clientCard');
  const [reason, setReason] = useState('');
  const [local, setLocal] = useState<string | undefined>();
  const submit = () => {
    const v = reason.trim();
    if (!v) return setLocal(t('validation.required'));
    if (v.length > REASON_MAX) return setLocal(t('validation.tooLong'));
    onSubmit({ reason: v, version });
  };
  return (
    <ActionDialog
      open={open}
      title={t('deal.reopenTitle')}
      submitLabel={t('deal.reopen')}
      pending={pending}
      error={error}
      onSubmit={submit}
      onClose={onClose}
      dirty={reason.trim() !== ''}
    >
      <Field label={t('deal.reopenReason')} error={local} required>
        <Textarea
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setLocal(undefined);
          }}
        />
      </Field>
    </ActionDialog>
  );
}
