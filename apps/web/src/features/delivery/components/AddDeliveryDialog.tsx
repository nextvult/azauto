import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import { Button, Checkbox, Dialog, Field, Input, Select } from '@/ui';
import { money, parseAmount } from '../format';
import { DlIcon } from '../icons';
import type { Courier, DeliveryDemo, DeliveryZone, ZoneOption } from '../types';
import { FormSection } from './shared';

export type NewDelivery = {
  courierId: string;
  zone: DeliveryZone;
  address: string;
  phone: string;
  collect: number;
  note: string;
  notify: boolean;
};

const FORM_ID = 'dl-add-delivery';

export function AddDeliveryDialog({
  open,
  onClose,
  couriers,
  zones,
  order,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  couriers: readonly Courier[];
  zones: readonly ZoneOption[];
  order: DeliveryDemo['nextOrder'];
  onSubmit: (v: NewDelivery) => void;
}) {
  const { t } = useTranslation('delivery');
  // Saqlanmagan o'zgarish bo'lsa Esc/fon/«×»/«Bekor qilish» avval tasdiq so'raydi (ui/Dialog `dirty`).
  const [dirty, setDirty] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    setDirty(false);
  }
  const closeRef = useRef<(() => void) | null>(null);
  return (
    <Dialog
      dirty={dirty}
      closeRef={closeRef}
      open={open}
      onClose={onClose}
      title={t('addDialog.title')}
      description={t('addDialog.description', { order: order.order, client: order.client })}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('addDialog.cancel')}
          </Button>
          <Button variant="primary" type="submit" form={FORM_ID}>
            <DlIcon name="send" />
            {t('addDialog.submit')}
          </Button>
        </>
      }
    >
      <div style={{ display: 'contents' }} onChange={() => setDirty(true)}>
        {open && (
          <AddDeliveryForm couriers={couriers} zones={zones} order={order} onSubmit={onSubmit} />
        )}
      </div>
    </Dialog>
  );
}

function AddDeliveryForm({
  couriers,
  zones,
  order,
  onSubmit,
}: {
  couriers: readonly Courier[];
  zones: readonly ZoneOption[];
  order: DeliveryDemo['nextOrder'];
  onSubmit: (v: NewDelivery) => void;
}) {
  const { t } = useTranslation('delivery');
  const canPrices = usePermission('settings.manage'); // zona narxi faqat adminga
  const [courierId, setCourierId] = useState(couriers[0]?.id ?? '');
  const [zone, setZone] = useState<DeliveryZone>('near');
  const [address, setAddress] = useState(order.address);
  const [phone, setPhone] = useState(order.phone);
  const [collect, setCollect] = useState('0');
  const [note, setNote] = useState('');
  const [notify, setNotify] = useState(true);
  const [errors, setErrors] = useState<{ address?: string; collect?: string }>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amount = parseAmount(collect);
    const next: typeof errors = {};
    if (!address.trim()) next.address = t('addDialog.errAddress');
    if (amount === null) next.collect = t('addDialog.errAmount');
    setErrors(next);
    if (next.address || next.collect || amount === null) return;
    onSubmit({
      courierId,
      zone,
      address: address.trim(),
      phone,
      collect: amount,
      note: note.trim(),
      notify,
    });
  };

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate>
      <FormSection icon="courier">{t('addDialog.who')}</FormSection>
      <div className="dl-form-grid">
        <Field label={t('addDialog.courier')}>
          <Select
            value={courierId}
            onChange={(e) => setCourierId(e.target.value)}
            options={couriers.map((c) => ({ value: c.id, label: c.name }))}
          />
        </Field>
        <Field label={t('addDialog.zone')}>
          <Select
            value={zone}
            onChange={(e) => setZone(e.target.value as DeliveryZone)}
            options={zones.map((z) => ({
              value: z.id,
              label: canPrices
                ? t('addDialog.zoneOption', { label: z.label, price: money(z.price) })
                : z.label,
            }))}
          />
        </Field>
      </div>
      <FormSection icon="place">{t('addDialog.where')}</FormSection>
      <div className="dl-form-grid">
        <div className="dl-full">
          <Field label={t('addDialog.address')} error={errors.address}>
            <Input
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                if (errors.address) setErrors((p) => ({ ...p, address: undefined }));
              }}
            />
          </Field>
        </div>
        <Field label={t('addDialog.phone')}>
          <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field
          label={t('addDialog.collect')}
          hint={t('addDialog.collectHint')}
          error={errors.collect}
        >
          <Input
            inputMode="numeric"
            value={collect}
            onChange={(e) => {
              setCollect(e.target.value);
              if (errors.collect) setErrors((p) => ({ ...p, collect: undefined }));
            }}
          />
        </Field>
      </div>
      <FormSection icon="chat">{t('addDialog.extra')}</FormSection>
      <div className="dl-form-grid">
        <div className="dl-full">
          <Field label={t('addDialog.note')}>
            <Input
              value={note}
              placeholder={t('addDialog.notePlaceholder')}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </div>
        <div className="dl-full">
          <Checkbox
            label={t('addDialog.notify')}
            checked={notify}
            onChange={(e) => setNotify(e.target.checked)}
          />
        </div>
      </div>
    </form>
  );
}
