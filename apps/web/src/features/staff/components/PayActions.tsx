import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, Textarea, toast } from '@/ui';
import { staffErrorMessage } from '../errors';
import { useStaffFormat } from '../format';
import { useAddFine, useCloseMonth, useSaveProfit } from '../queries';

// Oylik kartasidagi admin amallari (tz/07 5.13, 5.14): foyda summasi, qo'lda jarima, oyni yopish.

const MONEY_RE = /^\d{1,10}([.,]\d{1,2})?$/;
const toMoney = (v: string) => v.trim().replace(',', '.');

type Base = { open: boolean; onClose: () => void; userId: string; month: string };

/** «✎ Tuzatish» (5.13.2): shu xodim va oy uchun foyda summasi ($, ≥ 0). */
export function ProfitDialog({
  open,
  onClose,
  userId,
  month,
  current,
}: Base & { current: string }) {
  const { t } = useTranslation('payroll');
  const save = useSaveProfit();
  const [value, setValue] = useState(current === '0.00' ? '' : current);
  const [error, setError] = useState<string | undefined>();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = toMoney(value || '0');
    if (!MONEY_RE.test(v)) return setError(t('form.moneyInvalid'));
    save.mutate(
      { userId, month, profitUsd: v },
      {
        onSuccess: () => {
          toast.success(t('form.saved'));
          onClose();
        },
        onError: (err) => setError(staffErrorMessage(err)),
      },
    );
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={t('form.profitTitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('form.cancel')}</Button>
          <Button variant="primary" type="submit" form="st-profit" disabled={save.isPending}>
            {t('form.save')}
          </Button>
        </>
      }
    >
      <form id="st-profit" onSubmit={submit} noValidate>
        <Field label={t('form.profit')} error={error}>
          <Input
            inputMode="decimal"
            autoFocus
            value={value}
            placeholder="0.00"
            onChange={(e) => {
              setValue(e.target.value);
              setError(undefined);
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}

/** «➕ Jarima» (5.13.1, manba 5.4): summa ($, > 0) va sabab (200 belgigacha). */
export function FineDialog({ open, onClose, userId, month }: Base) {
  const { t } = useTranslation('payroll');
  const add = useAddFine();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = toMoney(amount);
    if (!MONEY_RE.test(v) || Number(v) <= 0) return setError(t('form.amountInvalid'));
    add.mutate(
      { userId, month, amountUsd: v, ...(reason.trim() ? { reason: reason.trim() } : {}) },
      {
        onSuccess: () => {
          toast.success(t('form.fineAdded'));
          setAmount('');
          setReason('');
          onClose();
        },
        onError: (err) => setError(staffErrorMessage(err)),
      },
    );
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={t('form.fineTitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('form.cancel')}</Button>
          <Button variant="primary" type="submit" form="st-fine" disabled={add.isPending}>
            {t('form.add')}
          </Button>
        </>
      }
    >
      <form id="st-fine" onSubmit={submit} noValidate className="st-form">
        <Field label={t('form.amount')} error={error} required>
          <Input
            inputMode="decimal"
            autoFocus
            value={amount}
            placeholder="0.00"
            onChange={(e) => {
              setAmount(e.target.value);
              setError(undefined);
            }}
          />
        </Field>
        <Field label={t('form.reason')}>
          <Textarea
            rows={2}
            maxLength={200}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}

/** «🔒 Oyni yopish» (5.14.2): hozirgi hisob qotiriladi; qayta yopish yangi versiya. */
export function CloseMonthDialog({
  open,
  onClose,
  userId,
  name,
  month,
  reclose,
}: Base & { name: string; reclose: boolean }) {
  const { t } = useTranslation('payroll');
  const f = useStaffFormat();
  const close = useCloseMonth();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={t('form.closeTitle', { name, month: f.month(month) })}
      description={reclose ? t('form.recloseText') : t('form.closeText')}
      footer={
        <>
          <Button onClick={onClose}>{t('form.cancel')}</Button>
          <Button
            variant="primary"
            disabled={close.isPending}
            onClick={() =>
              close.mutate(
                { userId, month },
                {
                  onSuccess: (r) => {
                    toast.success(t('form.closed', { v: r.version }));
                    onClose();
                  },
                },
              )
            }
          >
            {t('card.close')}
          </Button>
        </>
      }
    >
      {null}
    </Dialog>
  );
}
