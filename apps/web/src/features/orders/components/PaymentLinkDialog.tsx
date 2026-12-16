import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, toast } from '@/ui';
import { formatSum, paymentLinkDefault } from '../calc';
import { DEMO_PAYMENT_LINKS } from '../demo';
import { IconChat, IconCopy } from '../icons';
import type { Order } from '../types';

const MIN_SUM = 1000;

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Online to'lov havolasi (maket `#modal-buyurtma-havola`, 420 px). NAMUNA: Payme/Click
 * integratsiyasi oxirgi bosqichda — havolalar `demo.ts` dan; nusxalash haqiqiy (clipboard).
 */
export function PaymentLinkDialog({
  open,
  order,
  onClose,
}: {
  open: boolean;
  order: Order;
  onClose: () => void;
}) {
  const { t } = useTranslation('orders');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string>();
  const [created, setCreated] = useState(false);
  const [initial, setInitial] = useState('');
  const closeRef = useRef<(() => void) | null>(null);

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setAmount(String(paymentLinkDefault(order)));
      setInitial(String(paymentLinkDefault(order)));
      setError(undefined);
      setCreated(false);
    }
  }

  const create = () => {
    if (!(Number(amount) >= MIN_SUM)) {
      setError(t('link.amountMin'));
      return;
    }
    setCreated(true);
    toast.success(t('link.created'));
  };
  const copyLink = async (url: string) => {
    if (await copy(url)) toast.success(t('link.copied'));
    else toast.error(t('link.copyFailed'));
  };
  const sendChat = async () => {
    if (!created) {
      toast.info(t('link.createFirst'));
      return;
    }
    const text = t('link.chatText', {
      sum: formatSum(Number(amount)),
      links: DEMO_PAYMENT_LINKS.map((l) => `${l.provider}: ${l.url}`).join(', '),
    });
    if (await copy(text)) {
      toast.success(t('link.chatCopied'));
      onClose();
    } else toast.error(t('link.copyFailed'));
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      // Summa o'zgartirilib havola hali yaratilmagan bo'lsa — yopishdan oldin tasdiq.
      dirty={!created && amount !== initial}
      closeRef={closeRef}
      title={t('link.title', { id: order.id })}
      description={t('link.description')}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('link.close')}</Button>
          <Button variant="ghost" onClick={() => void sendChat()}>
            <IconChat />
            {t('link.sendChat')}
          </Button>
          <Button variant="primary" onClick={create}>
            {t('link.create')}
          </Button>
        </>
      }
    >
      <div className="or-link-form">
        <Field label={t('link.amount')} required hint={t('link.amountHint')} error={error}>
          {(control) => (
            <div className="or-input-group">
              <Input
                {...control}
                type="number"
                inputMode="numeric"
                min={MIN_SUM}
                step={1000}
                className="or-num"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError(undefined);
                  setCreated(false);
                }}
              />
              <span className="or-input-group__addon">{t('link.som')}</span>
            </div>
          )}
        </Field>
        {created && (
          <ul className="or-link-list" aria-label={t('link.links')}>
            {DEMO_PAYMENT_LINKS.map((l) => (
              <li key={l.provider}>
                <b>{l.provider}</b>
                <code>{l.url}</code>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('link.copyLabel', { provider: l.provider })}
                  onClick={() => void copyLink(l.url)}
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
