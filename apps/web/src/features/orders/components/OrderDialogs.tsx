import { settingDefault } from '@azauto/shared';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Button, Dialog, Field, Input, Select, Spinner, Textarea, toast } from '@/ui';
import { amountOf, formatSum } from '../money';
import { useAddWholesalePayment, useCancelOrder, useReadyMessage } from '../queries';
import type { Order } from '../types';
import { orderErrorMessage, useFirms } from './format';

/** Holat ochilganda bir marta ishlaydigan tiklash (render paytida, effektsiz). */
function useOnOpen(open: boolean, reset: () => void) {
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) reset();
  }
}

/** Bekor qilish (4.8.5): sabab majburiy, 1–500 belgi. */
export function CancelDialog({
  open,
  order,
  onClose,
}: {
  open: boolean;
  order: Order;
  onClose: () => void;
}) {
  const { t } = useTranslation('orders');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const cancel = useCancelOrder();
  const closeRef = useRef<(() => void) | null>(null);
  useOnOpen(open, () => {
    setReason('');
    setError(undefined);
  });
  const submit = () => {
    const r = reason.trim();
    if (!r) {
      setError(t('cancel.reasonRequired'));
      return;
    }
    cancel.mutate(
      { order, reason: r },
      {
        onSuccess: () => {
          toast.success(t('cancel.done', { id: order.label }));
          onClose();
        },
        onError: (e) => toast.error(orderErrorMessage(e)),
      },
    );
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      dirty={reason.trim() !== ''}
      closeRef={closeRef}
      title={t('cancel.title', { id: order.label })}
      description={t('cancel.description')}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('drawer.close')}</Button>
          <Button variant="danger" loading={cancel.isPending} onClick={submit}>
            {t('cancel.submit')}
          </Button>
        </>
      }
    >
      <Field label={t('cancel.reason')} required error={error}>
        <Textarea
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setError(undefined);
          }}
        />
      </Field>
    </Dialog>
  );
}

/** «Tayyor» ga o'tkazish (manba 3.2, 4.9.3): tayyor matn, «Tayyor + xabar» yoki «Faqat holat». */
export function ReadyDialog({
  open,
  order,
  pending,
  onClose,
  onSubmit,
}: {
  open: boolean;
  order: Pick<Order, 'id' | 'label'>;
  pending: boolean;
  onClose: () => void;
  onSubmit: (notify: boolean, text: string) => void;
}) {
  const { t } = useTranslation('orders');
  const msg = useReadyMessage(order.id, open);
  const [text, setText] = useState<string | null>(null);
  useOnOpen(open, () => setText(null));
  const value = text ?? msg.data?.text ?? '';
  const canSend = msg.data?.canSend === true;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('stage.readyTitle')}
      description={t('stage.readyDescription', { id: order.label })}
      footer={
        <>
          <Button onClick={() => onSubmit(false, '')} disabled={pending}>
            {t('stage.onlyStatus')}
          </Button>
          {canSend && (
            <Button
              variant="primary"
              loading={pending}
              disabled={!value.trim()}
              onClick={() => onSubmit(true, value.trim())}
            >
              {t('stage.readySend')}
            </Button>
          )}
        </>
      }
    >
      {msg.isPending ? (
        <Spinner label={t('common:loading')} />
      ) : canSend ? (
        <Field label={t('stage.message')}>
          <Textarea
            rows={4}
            maxLength={2000}
            value={value}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
      ) : (
        <p className="or-muted">{t('stage.noChannel')}</p>
      )}
    </Dialog>
  );
}

/** «To'landi» ga o'tkazishda qarz bo'lsa tasdiq (409 `ORDER_UNPAID_CONFIRM_REQUIRED`). */
export function PaidConfirmDialog({
  open,
  debt,
  pending,
  onClose,
  onConfirm,
}: {
  open: boolean;
  debt: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation('orders');
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={t('stage.paidTitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('new.cancel')}</Button>
          <Button variant="primary" loading={pending} onClick={onConfirm}>
            {t('stage.paidConfirm')}
          </Button>
        </>
      }
    >
      <p>{t('stage.paidQuestion', { sum: formatSum(debt) })}</p>
    </Dialog>
  );
}

/** Nasiyaga to'lov qo'shish (4.9.4): usul, summa, firma (kerak bo'lsa). */
export function AddPaymentDialog({
  open,
  order,
  onClose,
}: {
  open: boolean;
  order: Order;
  onClose: () => void;
}) {
  const { t } = useTranslation('orders');
  const settings = usePublicSettingsQuery();
  const methods = (
    settings.data?.['orders.paymentMethods'] ?? settingDefault('orders.paymentMethods')
  ).filter((m) => m.isActive !== false);
  const firms = useFirms();
  const add = useAddWholesalePayment();
  const [method, setMethod] = useState('CASH');
  const [amount, setAmount] = useState('');
  const [firm, setFirm] = useState('');
  const [error, setError] = useState<string>();
  const closeRef = useRef<(() => void) | null>(null);
  useOnOpen(open, () => {
    setMethod(methods.find((m) => m.code === 'CASH')?.code ?? methods[0]?.code ?? '');
    setAmount('');
    setFirm('');
    setError(undefined);
  });
  const m = methods.find((x) => x.code === method);
  const submit = () => {
    const a = m ? amountOf(amount, m.currency) : null;
    if (!m || !a) {
      setError(t('payment.amountInvalid'));
      return;
    }
    if (m.requiresFirm && !firm) {
      setError(t('new.firmRequired'));
      return;
    }
    add.mutate(
      { order, method: m.code, amount: a, firmCode: m.requiresFirm ? firm : null },
      {
        onSuccess: () => {
          toast.success(t('payment.added'));
          onClose();
        },
        onError: (e) => toast.error(orderErrorMessage(e)),
      },
    );
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      dirty={amount.trim() !== ''}
      closeRef={closeRef}
      title={t('payment.addTitle', { id: order.label })}
      description={t('payment.addDescription', {
        sum: formatSum(order.totals.debtUzs ?? '0'),
      })}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('new.cancel')}</Button>
          <Button variant="primary" loading={add.isPending} onClick={submit}>
            {t('payment.add')}
          </Button>
        </>
      }
    >
      <div className="or-link-form">
        <Field label={t('payment.method')}>
          <Select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            options={methods.map((x) => ({ value: x.code, label: x.name }))}
          />
        </Field>
        <Field label={t('payment.amount')} required error={error}>
          <Input
            inputMode={m?.currency === 'USD' ? 'decimal' : 'numeric'}
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(undefined);
            }}
          />
        </Field>
        {m?.requiresFirm && (
          <Field label={t('new.firmWhich')} required>
            <Select
              value={firm}
              placeholder={t('new.firmPick')}
              onChange={(e) => setFirm(e.target.value)}
              options={firms.map((f) => ({ value: f.code, label: f.name }))}
            />
          </Field>
        )}
      </div>
    </Dialog>
  );
}
