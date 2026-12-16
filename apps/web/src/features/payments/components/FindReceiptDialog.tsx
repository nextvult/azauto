import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Dialog, Field, Input } from '@/ui';
import { digits, formatSum, statusTone } from '../logic';
import type { PaymentReceipt } from '../types';

type Props = {
  open: boolean;
  onClose: () => void;
  receipts: readonly PaymentReceipt[];
  initialAmount: number;
  /** Topilgan chek bosilsa: ro'yxatda tanlash. */
  onPick: (id: string) => void;
  /** «To'lovlar sahifasiga o'tish»: ro'yxatni shu summa bilan suzish. */
  onShowAll: (amount: string) => void;
};

/** «Chekni topish» oynasi (maket `#modal-chek-topish`): summa bo'yicha qidiradi. */
export function FindReceiptDialog({
  open,
  onClose,
  receipts,
  initialAmount,
  onPick,
  onShowAll,
}: Props) {
  const { t } = useTranslation('payments');
  const [value, setValue] = useState(formatSum(initialAmount));
  const n = digits(value);
  const found = n ? receipts.filter((r) => r.amount === n) : [];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('find.title')}
      description={t('find.description')}
      footer={
        <>
          <Button onClick={onClose}>{t('find.close')}</Button>
          <Button variant="primary" onClick={() => onShowAll(value)}>
            {t('find.goTo')}
          </Button>
        </>
      }
    >
      <div className="pay-find">
        <Field label={t('find.amount')}>
          {(control) => (
            <div className="pay-input-group">
              <Input
                {...control}
                inputMode="numeric"
                autoComplete="off"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
              <span className="pay-input-group__addon">{t('currency')}</span>
            </div>
          )}
        </Field>
        <div>
          <div className="pay-find__label">{t('find.found')}</div>
          <div className="pay-find__list" aria-live="polite">
            {found.length === 0 ? (
              <div className="pay-empty pay-empty--sm">
                <h3>{n ? t('find.notFound') : t('find.enterAmount')}</h3>
              </div>
            ) : (
              found.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="pay-find__row"
                  onClick={() => onPick(r.id)}
                >
                  <span className="pay-avatar" aria-hidden="true">
                    {r.initials}
                  </span>
                  <span className="pay-find__main">
                    <span className="pay-find__name">{r.client}</span>
                    <span className="pay-find__meta ui-num">
                      {t('when', { day: r.day, time: r.time })} · {r.service} · {r.card}
                    </span>
                  </span>
                  <Badge tone={statusTone(r.status)}>{t(`status.${r.status}`)}</Badge>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
