import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { Button, Dialog, ErrorState, Field, Input, Spinner } from '@/ui';
import { digits, initials, receiptTime, serviceKey } from '../logic';
import { useFindReceipts } from '../queries';
import type { Receipt } from '../types';
import { useFormat } from '../useFormat';
import { StatusBadge } from './StatusBadge';

/** Summa yozilgach so'rov ketguncha kutish (F.5.3). */
const FIND_DEBOUNCE_MS = 250;

type Props = {
  open: boolean;
  onClose: () => void;
  /** Topilgan chek bosilsa: ro'yxatda shu summa bilan ko'rsatib, chekni tanlash. */
  onPick: (receipt: Receipt, amount: string) => void;
  /** «To'lovlar sahifasiga o'tish»: ro'yxatni shu summa bilan suzish. */
  onShowAll: (amount: string) => void;
};

/**
 * «Chekni topish» oynasi (maket `#modal-chek-topish`, manba 06 3.4): summa bo'yicha qaysi mijoz
 * to'laganini topadi. Server `GET /receipts?amount=` — sozlamadagi aniqlik (`tol`) ichida (4.11.4).
 */
export function FindReceiptDialog({ open, onClose, onPick, onShowAll }: Props) {
  const { t } = useTranslation('payments');
  const fmt = useFormat();
  const [value, setValue] = useState('');
  const amount = useDebouncedValue(digits(value), FIND_DEBOUNCE_MS);
  const find = useFindReceipts(amount === '0' ? '' : amount);
  const found = find.data?.items ?? [];
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('find.title')}
      description={t('find.description')}
      footer={
        <>
          <Button onClick={onClose}>{t('find.close')}</Button>
          <Button variant="primary" disabled={!digits(value)} onClick={() => onShowAll(value)}>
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
          <div className="pay-find__list" aria-live="polite" aria-busy={find.isFetching}>
            {!amount || amount === '0' ? (
              <div className="pay-empty pay-empty--sm">
                <h3>{t('find.enterAmount')}</h3>
              </div>
            ) : find.isPending ? (
              <div className="pay-empty pay-empty--sm">
                <Spinner size="sm" label={t('common:loading')} />
              </div>
            ) : find.isError ? (
              <ErrorState onRetry={() => void find.refetch()} />
            ) : found.length === 0 ? (
              <div className="pay-empty pay-empty--sm">
                <h3>{t('find.notFound')}</h3>
              </div>
            ) : (
              found.map((r) => {
                const service = serviceKey(r.service);
                const meta = [
                  fmt.dateTime(receiptTime(r)),
                  fmt.money(r.amount, r.currency),
                  service ? t(service) : r.service,
                  r.cardLast4 ? `*${r.cardLast4}` : null,
                ].filter(Boolean);
                return (
                  <button
                    key={r.id}
                    type="button"
                    className="pay-find__row"
                    onClick={() => onPick(r, value)}
                  >
                    <span className="pay-avatar" aria-hidden="true">
                      {initials(r.client?.name ?? r.payerName ?? '')}
                    </span>
                    <span className="pay-find__main">
                      <span className="pay-find__name">{r.client?.name ?? r.payerName ?? '—'}</span>
                      <span className="pay-find__meta ui-num">{meta.join(' · ')}</span>
                    </span>
                    <StatusBadge receipt={r} />
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
