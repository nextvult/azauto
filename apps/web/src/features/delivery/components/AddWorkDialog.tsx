import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, Field, Input, Select } from '@/ui';
import { money, parseAmount } from '../format';
import { DlIcon } from '../icons';
import type { Master, ServiceOption } from '../types';
import { FormSection } from './shared';

export type NewWork = {
  masterId: string;
  dateText: string;
  /** `null` — «Boshqa ish» (erkin ish). */
  service: ServiceOption | null;
  client: string;
  car: string;
  amount: number;
};

const FORM_ID = 'dl-add-work';
const OTHER = 'other';

export function AddWorkDialog({
  open,
  onClose,
  masters,
  services,
  defaultDate,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  masters: readonly Master[];
  services: readonly ServiceOption[];
  defaultDate: string;
  onSubmit: (v: NewWork) => void;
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
      title={t('workDialog.title')}
      description={t('workDialog.description')}
      footer={
        <>
          <Button variant="ghost" onClick={() => closeRef.current?.()}>
            {t('addDialog.cancel')}
          </Button>
          <Button variant="primary" type="submit" form={FORM_ID}>
            <DlIcon name="plus" />
            {t('workDialog.submit')}
          </Button>
        </>
      }
    >
      <div style={{ display: 'contents' }} onChange={() => setDirty(true)}>
        {open && (
          <AddWorkForm
            masters={masters}
            services={services}
            defaultDate={defaultDate}
            onSubmit={onSubmit}
          />
        )}
      </div>
    </Dialog>
  );
}

function AddWorkForm({
  masters,
  services,
  defaultDate,
  onSubmit,
}: {
  masters: readonly Master[];
  services: readonly ServiceOption[];
  defaultDate: string;
  onSubmit: (v: NewWork) => void;
}) {
  const { t } = useTranslation('delivery');
  const [masterId, setMasterId] = useState(masters[0]?.id ?? '');
  const [dateText, setDateText] = useState(defaultDate);
  const [serviceId, setServiceId] = useState(services[0]?.id ?? OTHER);
  const [client, setClient] = useState('');
  const [amount, setAmount] = useState(money(services[0]?.price ?? 0));
  const [errors, setErrors] = useState<{ client?: string; amount?: string }>({});
  const service = services.find((s) => s.id === serviceId) ?? null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const sum = parseAmount(amount);
    const next: typeof errors = {};
    if (!client.trim()) next.client = t('workDialog.errClient');
    if (sum === null || sum === 0) next.amount = t('workDialog.errAmount');
    setErrors(next);
    if (next.client || next.amount || sum === null) return;
    const [name = '', ...car] = client.split(',');
    onSubmit({
      masterId,
      dateText,
      service,
      client: name.trim(),
      car: car.join(',').trim(),
      amount: sum,
    });
  };

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate>
      <FormSection icon="master">{t('workDialog.who')}</FormSection>
      <div className="dl-form-grid">
        <Field label={t('workDialog.master')}>
          <Select
            value={masterId}
            onChange={(e) => setMasterId(e.target.value)}
            options={masters.map((m) => ({ value: m.id, label: m.name }))}
          />
        </Field>
        <Field label={t('workDialog.date')}>
          <Input value={dateText} onChange={(e) => setDateText(e.target.value)} />
        </Field>
      </div>
      <FormSection icon="edit">{t('workDialog.what')}</FormSection>
      <div className="dl-form-grid">
        <div className="dl-full">
          <Field label={t('workDialog.service')}>
            <Select
              value={serviceId}
              onChange={(e) => {
                const id = e.target.value;
                setServiceId(id);
                const s = services.find((x) => x.id === id);
                if (s) setAmount(money(s.price));
                setErrors((p) => ({ ...p, amount: undefined }));
              }}
              options={[
                ...services.map((s) => ({
                  value: s.id,
                  label: t('workDialog.serviceOption', { title: s.title, price: money(s.price) }),
                })),
                { value: OTHER, label: t('workDialog.other') },
              ]}
            />
          </Field>
        </div>
        <Field label={t('workDialog.client')} error={errors.client}>
          <Input
            value={client}
            placeholder={t('workDialog.clientPlaceholder')}
            onChange={(e) => {
              setClient(e.target.value);
              setErrors((p) => ({ ...p, client: undefined }));
            }}
          />
        </Field>
        <Field label={t('workDialog.amount')} error={errors.amount}>
          <Input
            inputMode="numeric"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setErrors((p) => ({ ...p, amount: undefined }));
            }}
          />
        </Field>
      </div>
    </form>
  );
}
