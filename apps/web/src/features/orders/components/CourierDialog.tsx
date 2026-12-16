import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import { Button, Checkbox, Dialog, Field, Input, Select, toast } from '@/ui';
import { formatSum, orderPaid, orderTotal, parseAmount } from '../calc';
import { IconChat, IconPin, IconSend, IconTruck } from '../icons';
import { useCatalog, useOrderMutations } from '../queries';
import type { Order } from '../types';

/**
 * Kuryerga berish (maket `12-kuryer-usta.html` `#modal-ku-yetkazish`). NAMUNA: kuryerlar va
 * zonalar `demo.ts` dan; natija buyurtmaning yetkazish yozuviga lokal yoziladi (serverga emas).
 */
export function CourierDialog({
  open,
  order,
  onClose,
}: {
  open: boolean;
  order: Order;
  onClose: () => void;
}) {
  const { t } = useTranslation('orders');
  const catalog = useCatalog().data;
  const { update } = useOrderMutations();
  // Zona narxi (kuryer haqi) faqat adminga — Kuryer va usta sahifasidagi qoida bilan bir xil (F-05).
  const canPrices = usePermission('settings.manage');
  const [courier, setCourier] = useState('');
  const [zone, setZone] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [collect, setCollect] = useState('0');
  const [comment, setComment] = useState('');
  const [notify, setNotify] = useState(true);
  const [error, setError] = useState<string>();
  // Saqlanmagan o'zgarish bo'lsa Esc/fon/«×»/«Bekor qilish» avval tasdiq so'raydi (ui/Dialog `dirty`).
  const [dirty, setDirty] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);

  // Har ochilishda forma yangidan (effekt emas — render paytida, React tavsiyasi).
  const [seen, setSeen] = useState<{ open: boolean; ready: boolean }>({
    open: false,
    ready: false,
  });
  if (seen.open !== open || seen.ready !== !!catalog) {
    setSeen({ open, ready: !!catalog });
    if (open && catalog) {
      setCourier(catalog.couriers[0] ?? '');
      setZone(catalog.zones[0]?.name ?? '');
      setAddress('');
      setPhone(order.client.phone);
      setCollect(formatSum(Math.max(0, orderTotal(order) - orderPaid(order))));
      setComment('');
      setNotify(true);
      setError(undefined);
      setDirty(false);
    }
  }

  const submit = () => {
    if (!address.trim()) {
      setError(t('courier.addressRequired'));
      return;
    }
    update(order.id, (o) => ({
      ...o,
      delivery: { state: 'onRoad', courier, zone, collect: parseAmount(collect) },
    }));
    toast.success(t('courier.done', { id: order.id, courier }));
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('courier.title')}
      description={t('courier.description', { id: order.id, client: order.client.name })}
      dirty={dirty}
      closeRef={closeRef}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('courier.cancel')}
          </Button>
          <Button variant="primary" onClick={submit}>
            <IconSend />
            {t('courier.submit')}
          </Button>
        </>
      }
    >
      <div className="or-form" onChange={() => setDirty(true)}>
        <h3 className="or-form__section">
          <IconTruck />
          {t('courier.who')}
        </h3>
        <div className="or-form__grid">
          <Field label={t('courier.courier')}>
            <Select
              value={courier}
              onChange={(e) => setCourier(e.target.value)}
              options={(catalog?.couriers ?? []).map((c) => ({ value: c, label: c }))}
            />
          </Field>
          <Field label={t('courier.zone')}>
            <Select
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              options={(catalog?.zones ?? []).map((z) => ({
                value: z.name,
                label: canPrices
                  ? t('courier.zoneOption', {
                      name: z.name,
                      hint: z.hint,
                      price: formatSum(z.price),
                    })
                  : t('courier.zoneOptionNoPrice', { name: z.name, hint: z.hint }),
              }))}
            />
          </Field>
        </div>
        <h3 className="or-form__section">
          <IconPin />
          {t('courier.where')}
        </h3>
        <div className="or-form__grid">
          <div className="or-form__full">
            <Field label={t('courier.address')} required error={error}>
              <Input
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  setError(undefined);
                }}
              />
            </Field>
          </div>
          <Field label={t('courier.phone')}>
            <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label={t('courier.collect')} hint={t('courier.collectHint')}>
            <Input
              inputMode="numeric"
              value={collect}
              onChange={(e) => setCollect(e.target.value)}
              onBlur={() => setCollect(formatSum(parseAmount(collect)))}
            />
          </Field>
        </div>
        <h3 className="or-form__section">
          <IconChat />
          {t('courier.extra')}
        </h3>
        <div className="or-form__grid">
          <div className="or-form__full">
            <Field label={t('courier.comment')}>
              <Input
                value={comment}
                placeholder={t('courier.commentPlaceholder')}
                onChange={(e) => setComment(e.target.value)}
              />
            </Field>
          </div>
          <div className="or-form__full">
            <Checkbox
              label={t('courier.notify')}
              checked={notify}
              onChange={(e) => setNotify(e.target.checked)}
            />
          </div>
        </div>
      </div>
    </Dialog>
  );
}
