import { settingDefault } from '@azauto/shared';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Button, Dialog, Field, Input, toast } from '@/ui';
import { ordersApi } from '../api';
import { IconChat, IconCopy } from '../icons';
import { amountOf, formatSum, toTiyin } from '../money';
import { useCreateInvoices } from '../queries';
import type { InvoiceCreateResponse, Order } from '../types';
import { orderErrorMessage } from './format';

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Online to'lov havolasi (manba 04, 4.1; tz/06 4.10.3): `POST /orders/:id/invoices`. Summa standart —
 * to'lanmagan qism; eng kami `payments.invoiceMinAmountUzs`. Har sozlangan provayderga bitta havola.
 * «Mijozga chatda yuborish» — tayyor matn (`share-text`) nusxalanadi, xodim chatga qo'yib o'zi yuboradi.
 */
export function PaymentLinkDialog({
  open,
  order,
  defaultSum,
  onClose,
}: {
  open: boolean;
  order: Order;
  defaultSum: string;
  onClose: () => void;
}) {
  const { t } = useTranslation('orders');
  const settings = usePublicSettingsQuery();
  const min =
    settings.data?.['payments.invoiceMinAmountUzs'] ??
    settingDefault('payments.invoiceMinAmountUzs');
  const initial = defaultSum.replace(/\.00$/, '');
  const [amount, setAmount] = useState(initial);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<InvoiceCreateResponse | null>(null);
  const create = useCreateInvoices(order);
  const closeRef = useRef<(() => void) | null>(null);

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setAmount(initial);
      setError(undefined);
      setResult(null);
    }
  }

  const submit = () => {
    const a = amountOf(amount, 'UZS');
    if (!a || (toTiyin(a) ?? 0n) < (toTiyin(String(min)) ?? 0n)) {
      setError(t('link.amountMin', { min: formatSum(String(min)) }));
      return;
    }
    create.mutate(a, {
      onSuccess: (r) => {
        setResult(r);
        if (r.invoices.length) toast.success(t('link.created'));
        for (const e of r.errors ?? [])
          toast.error(t('link.providerError', { provider: e.provider }));
      },
      onError: (e) => setError(orderErrorMessage(e)),
    });
  };
  const copyLink = async (url: string) => {
    if (await copy(url)) toast.success(t('link.copied'));
    else toast.error(t('link.copyFailed'));
  };
  const sendChat = async () => {
    if (!result) return;
    try {
      const { text } = await ordersApi.shareText(order.id, result.groupId);
      if (await copy(text)) {
        toast.success(t('link.chatCopied'));
        onClose();
      } else toast.error(t('link.copyFailed'));
    } catch (e) {
      toast.error(orderErrorMessage(e));
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      dirty={!result && amount !== initial}
      closeRef={closeRef}
      title={t('link.title', { id: order.label })}
      description={t('link.description')}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('link.close')}</Button>
          {result && result.invoices.length > 0 && (
            <Button variant="ghost" onClick={() => void sendChat()}>
              <IconChat />
              {t('link.sendChat')}
            </Button>
          )}
          {!result && (
            <Button variant="primary" loading={create.isPending} onClick={submit}>
              {t('link.create')}
            </Button>
          )}
        </>
      }
    >
      <div className="or-link-form">
        <Field
          label={t('link.amount')}
          required
          hint={t('link.amountHint', { min: formatSum(String(min)) })}
          error={error}
        >
          {(control) => (
            <div className="or-input-group">
              <Input
                {...control}
                inputMode="numeric"
                className="or-num"
                value={amount}
                disabled={!!result}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError(undefined);
                }}
              />
              <span className="or-input-group__addon">{t('link.som')}</span>
            </div>
          )}
        </Field>
        {result && result.invoices.length > 0 && (
          <ul className="or-link-list" aria-label={t('link.links')}>
            {result.invoices.map((l) => (
              <li key={l.id}>
                <b>{l.provider}</b>
                <code>{l.paymentUrl}</code>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('link.copyLabel', { provider: l.provider })}
                  onClick={() => void copyLink(l.paymentUrl)}
                >
                  <IconCopy />
                  {t('link.copy')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
