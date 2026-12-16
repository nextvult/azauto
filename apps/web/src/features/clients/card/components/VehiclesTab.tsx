import { vehicleInput } from '@azauto/shared';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Button, Dialog, EmptyState, Field, Input, Select, toast, usePresence } from '@/ui';
import type { ClientCard } from '../../types';
import {
  useAddVehicleMutation,
  useSelectDealVehicleMutation,
  useVehicleModelsQuery,
} from '../queries';
import { formKeyOfPath } from '../serverErrors';
import type { VehicleFormValues } from '../types';
import { vehicleFieldToServer } from '../validation';
import { vehicleTitle } from '../vehicle';
import { VehicleRow } from './VehicleRow';

const FIELDS = ['model', 'year', 'vehicleTypeCode', 'mileageKm', 'vin', 'plateNumber'] as const;
const EMPTY: VehicleFormValues = {
  model: '',
  year: '',
  vehicleTypeCode: '',
  mileageKm: '',
  vin: '',
  plateNumber: '',
};
const MAX_SUGGESTIONS = 8;

type Errors = Partial<Record<keyof VehicleFormValues | 'root', string>>;

/** Yangi mashina oynasi (manba 6.4): yaratish — aniq tugma bilan (F.11.1), shared sxema bilan. */
function AddVehicleDialog({
  clientId,
  onClose,
  open,
}: {
  clientId: string;
  onClose: () => void;
  open: boolean;
}) {
  const { t } = useTranslation(['clientCard', 'common']);
  const { data: settings } = usePublicSettingsQuery();
  const [values, setValues] = useState<VehicleFormValues>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [suggest, setSuggest] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);
  const dirty = FIELDS.some((f) => values[f].trim() !== EMPTY[f].trim());
  const add = useAddVehicleMutation(clientId);
  const search = useSearchTerm(values.model);
  const models = useVehicleModelsQuery(search.term, search.enabled && suggest);
  const suggestions = (models.data ?? [])
    .filter((m) => m.name !== values.model)
    .slice(0, MAX_SUGGESTIONS);
  const types = (settings?.['vehicles.types'] ?? []).map((v) => ({ value: v.code, label: v.name }));

  const change = (f: keyof VehicleFormValues, v: string) => {
    setValues((s) => ({ ...s, [f]: v }));
    setErrors((e) => ({ ...e, [f]: undefined }));
  };

  const submit = () => {
    const body: Record<string, unknown> = {};
    for (const f of FIELDS) {
      const v = vehicleFieldToServer(f, values[f]);
      if (v !== null) body[f] = v;
    }
    const parsed = vehicleInput.safeParse(body);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const f = String(issue.path[0] ?? 'model') as keyof VehicleFormValues;
        next[f] ??= f === 'model' ? t('validation.required') : t(`validation.vehicle.${f}`);
      }
      setErrors(next);
      return;
    }
    add.mutate(parsed.data, {
      onSuccess: () => {
        toast.success(t('vehicle.added'));
        onClose();
      },
      onError: (err) => {
        const fields =
          isApiError(err) && err.code === 'VALIDATION_ERROR'
            ? ((err.details as { fields?: Record<string, unknown> } | undefined)?.fields ?? {})
            : {};
        const next: Errors = {};
        for (const path of Object.keys(fields)) {
          next[formKeyOfPath(path) as keyof VehicleFormValues] = errorMessage(err);
        }
        if (!Object.keys(next).length) next.root = errorMessage(err);
        setErrors(next);
      },
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('vehicle.addTitle')}
      dirty={dirty}
      closeRef={closeRef}
      footer={
        <>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button variant="primary" loading={add.isPending} onClick={submit}>
            {t('common:add')}
          </Button>
        </>
      }
    >
      <form
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label={t('vehicle.field.model')} error={errors.model} required>
          <Input
            value={values.model}
            autoComplete="off"
            onFocus={() => setSuggest(true)}
            onChange={(e) => change('model', e.target.value)}
          />
        </Field>
        {suggestions.length > 0 && (
          <ul className="client-card__suggestions" aria-label={t('vehicle.suggestions')}>
            {suggestions.map((m) => (
              <li key={m.id}>
                <Button
                  variant="ghost"
                  onClick={() => {
                    change('model', m.name);
                    setSuggest(false);
                  }}
                >
                  {m.name}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {(['year', 'mileageKm', 'vin', 'plateNumber'] as const).map((f) => (
          <Field key={f} label={t(`vehicle.field.${f}`)} error={errors[f]}>
            <Input
              inputMode={f === 'year' || f === 'mileageKm' ? 'numeric' : undefined}
              value={values[f]}
              onChange={(e) => change(f, e.target.value)}
            />
          </Field>
        ))}
        <Field label={t('vehicle.field.vehicleTypeCode')} error={errors.vehicleTypeCode}>
          <Select
            value={values.vehicleTypeCode}
            placeholder={t('field.notSelected')}
            options={types}
            onChange={(e) => change('vehicleTypeCode', e.target.value)}
          />
        </Field>
        {errors.root && (
          <div role="alert" className="client-card__error">
            {errors.root}
          </div>
        )}
      </form>
    </Dialog>
  );
}

/** Murojaat uchun mashina tanlash (1.7.6) — optimistic (F.5.5). */
function DealVehicleSelect({ card }: { card: ClientCard }) {
  const { t } = useTranslation('clientCard');
  const select = useSelectDealVehicleMutation(card.id);
  const deal = card.activeDeal;
  if (!deal || card.vehicles.length === 0) return null;
  return (
    <Field label={t('vehicle.forDeal', { number: deal.number })}>
      <Select
        value={deal.vehicleId ?? ''}
        placeholder={t('field.notSelected')}
        options={card.vehicles.map((v) => ({ value: v.id, label: vehicleTitle(v) }))}
        disabled={select.isPending}
        onChange={(e) =>
          select.mutate(
            { dealId: deal.id, vehicleId: e.target.value || null, version: deal.version },
            { onError: (err) => toast.error(errorMessage(err)) },
          )
        }
      />
    </Field>
  );
}

/** Manba 6.4 «Avtomobil» tab. Ro'yxat kartadan (`GET /clients/:id/vehicles` backendda yo'q). */
export function VehiclesTab({ card }: { card: ClientCard }) {
  const { t } = useTranslation('clientCard');
  const [adding, setAdding] = useState(false);
  // Yopilgach chiqish animatsiyasi tugaguncha chiziladi; keyin olinadi (forma qayta toza ochiladi).
  const addingPresence = usePresence(adding);
  return (
    <div className="client-card__vehicles">
      <DealVehicleSelect card={card} />
      {card.vehicles.length === 0 && <EmptyState title={t('vehicle.empty')} />}
      {card.vehicles.map((v) => (
        <VehicleRow key={v.id} clientId={card.id} vehicle={v} />
      ))}
      <Button onClick={() => setAdding(true)}>{t('vehicle.add')}</Button>
      {addingPresence.mounted && (
        <AddVehicleDialog open={adding} clientId={card.id} onClose={() => setAdding(false)} />
      )}
    </div>
  );
}
