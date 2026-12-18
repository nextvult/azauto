import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, toast } from '@/ui';
import { round2 } from '../calc';
import { dayMonth, num } from '../format';
import type { PayEmployee } from '../types';

export type ActionKind = 'profit' | 'fine' | 'close';

type Props = {
  kind: ActionKind | null;
  e: PayEmployee;
  month: string;
  onClose: () => void;
  onCloseMonth: () => void;
  /** Namuna ustidagi o'zgarish (lokal kesh, serverga yozilmaydi). */
  onApply: (fn: (target: PayEmployee, rate: number) => void) => void;
};

/** Oddiy o'nlik son (`1 250,5`); `1e3`, `0x10` kabi yozuvlar qabul qilinmaydi. */
const toNumber = (v: string) => {
  const s = v.replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
};
/** Bir amaldagi eng katta summa, dollarda (xato kiritishdan himoya). */
const MAX_USD = 100_000;

/** Hisob kartasidagi amallar oynasi: foyda tuzatish, jarima, oyni yopish. */
export function ActionDialog({ kind, e, month, onClose, onCloseMonth, onApply }: Props) {
  const { t } = useTranslation('payroll');
  const formId = useId();
  const closeRef = useRef<(() => void) | null>(null);
  // Forma o'zgarganmi: yopishda tasdiq. Har ochilishda (tur/xodim) yangidan.
  const formKey = kind ? `${kind}-${e.id}` : null;
  const [dirty, setDirty] = useState<string | null>(null);
  const close = () => {
    setDirty(null);
    onClose();
  };
  // Har ochilishda forma yangidan (kalit — tur va xodim).
  return (
    <Dialog
      open={kind !== null}
      onClose={close}
      dirty={dirty !== null && dirty === formKey}
      closeRef={closeRef}
      title={kind ? t(`action.${kind}.title`, { name: e.name, month }) : ''}
      description={kind ? t(`action.${kind}.hint`) : undefined}
      width={460}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('cancel')}
          </Button>
          <Button type="submit" form={formId} variant="primary">
            {kind ? t(`action.${kind}.submit`) : ''}
          </Button>
        </>
      }
    >
      {kind && (
        <ActionForm
          key={formKey}
          formId={formId}
          onDirty={() => setDirty(formKey)}
          kind={kind}
          e={e}
          onClose={close}
          onCloseMonth={onCloseMonth}
          onApply={onApply}
        />
      )}
    </Dialog>
  );
}

function ActionForm({
  formId,
  kind,
  e,
  onClose,
  onCloseMonth,
  onApply,
  onDirty,
}: Omit<Props, 'kind' | 'month'> & { kind: ActionKind; formId: string; onDirty: () => void }) {
  const { t } = useTranslation('payroll');
  const c = e.calc;
  const [text, setText] = useState('');
  const [amount, setAmount] = useState(kind === 'profit' ? String(c.profitUsd) : '');
  const [errors, setErrors] = useState<{ text?: string; amount?: string }>({});
  const today = dayMonth(t, new Date());

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (kind === 'close') {
      onCloseMonth();
      onClose();
      return;
    }
    const n = toNumber(amount);
    const next: typeof errors = {};
    if (kind === 'fine' && !text.trim()) next.text = t('action.required');
    if (!amount.trim() || !Number.isFinite(n) || n <= 0) next.amount = t('action.positive');
    else if (n > MAX_USD) next.amount = t('action.tooLarge', { max: num(MAX_USD) });
    setErrors(next);
    if (next.text || next.amount) return;

    onApply((target) => {
      const tc = target.calc;
      if (kind === 'profit') tc.profitUsd = round2(n);
      if (kind === 'fine') tc.manual.push({ date: today, reason: text.trim(), usd: round2(n) });
    });
    toast.success(t(`action.${kind}.done`));
    onClose();
  };

  return (
    <form id={formId} className="pr-form" onSubmit={submit} noValidate>
      {kind === 'close' ? (
        <p className="pr-form__text">{t('action.close.text')}</p>
      ) : (
        <>
          {kind === 'fine' && (
            <Field label={t('action.fine.reason')} required error={errors.text}>
              <Input
                value={text}
                maxLength={200}
                onChange={(ev) => {
                  setText(ev.target.value);
                  onDirty();
                }}
                autoFocus
              />
            </Field>
          )}
          <Field
            label={t(kind === 'profit' ? 'action.profit.label' : 'action.sumUsd')}
            required
            error={errors.amount}
          >
            <Input
              className="pr-num"
              inputMode="decimal"
              value={amount}
              onChange={(ev) => {
                setAmount(ev.target.value);
                onDirty();
              }}
              autoFocus={kind === 'profit'}
            />
          </Field>
        </>
      )}
    </form>
  );
}
