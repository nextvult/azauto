import { useRef, useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input } from '@/ui';
import { money, parseAmount } from '../format';
import { DlIcon } from '../icons';
import type { Courier } from '../types';
import { FormSection } from './shared';

const FORM_ID = 'dl-cash';

export function CashDialog({
  courier,
  onClose,
  onSubmit,
}: {
  courier: Courier | null;
  onClose: () => void;
  onSubmit: (courier: Courier, amount: number) => void;
}) {
  const { t } = useTranslation('delivery');
  // Saqlanmagan o'zgarish bo'lsa Esc/fon/«×»/«Bekor qilish» avval tasdiq so'raydi (ui/Dialog `dirty`).
  const [dirty, setDirty] = useState(false);
  const [wasOpen, setWasOpen] = useState(courier !== null);
  if (wasOpen !== (courier !== null)) {
    setWasOpen(courier !== null);
    setDirty(false);
  }
  const closeRef = useRef<(() => void) | null>(null);
  return (
    <Dialog
      dirty={dirty}
      closeRef={closeRef}
      open={courier !== null}
      onClose={onClose}
      size="sm"
      title={t('cashDialog.title')}
      description={
        courier && (
          <Trans
            t={t}
            i18nKey="cashDialog.courier"
            values={{ name: courier.name }}
            components={{ b: <b /> }}
          />
        )
      }
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('addDialog.cancel')}
          </Button>
          <Button variant="primary" type="submit" form={FORM_ID}>
            <DlIcon name="check" />
            {t('cashDialog.submit')}
          </Button>
        </>
      }
    >
      <div style={{ display: 'contents' }} onChange={() => setDirty(true)}>
        {courier && <CashForm key={courier.id} courier={courier} onSubmit={onSubmit} />}
      </div>
    </Dialog>
  );
}

function CashForm({
  courier,
  onSubmit,
}: {
  courier: Courier;
  onSubmit: (courier: Courier, amount: number) => void;
}) {
  const { t } = useTranslation('delivery');
  const [value, setValue] = useState(money(courier.cash));
  const [error, setError] = useState<string>();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = parseAmount(value);
    if (amount === null) return setError(t('cashDialog.errAmount'));
    if (amount === 0) return setError(t('cashDialog.errZero'));
    if (amount > courier.cash) return setError(t('cashDialog.errTooMuch'));
    onSubmit(courier, amount);
  };

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate>
      <FormSection icon="money">{t('cashDialog.section')}</FormSection>
      <div className="dl-stack">
        <div className="dl-line dl-line--plain">
          <span>{t('cashDialog.inHand')}</span>
          <b>{t('sum', { sum: money(courier.cash) })}</b>
        </div>
        <Field label={t('cashDialog.amount')} hint={t('cashDialog.amountHint')} error={error}>
          <Input
            inputMode="numeric"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setError(undefined);
            }}
          />
        </Field>
        <div className="dl-banner">
          <DlIcon name="info" />
          <span>{t('cashDialog.banner')}</span>
        </div>
      </div>
    </form>
  );
}
