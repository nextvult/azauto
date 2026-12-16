import type { VehicleInput } from '@azauto/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { Button, Dialog, Field, Input, Select, toast } from '@/ui';
import { ClientsIcon } from '../../icons';
import type { ClientVehicle } from '../../types';
import { cardApi } from '../api';
import { refetchClientCard, useDeleteVehicleMutation, useInvalidateCard } from '../queries';
import type { VehicleFormValues } from '../types';
import { useAutosaveForm } from '../useAutosaveForm';
import { usePendingChanges } from '../usePendingChanges';
import { validateVehiclePatch, vehicleFieldToServer } from '../validation';
import { VEHICLE_ENTITY, vehicleTitle } from '../vehicle';
import { PendingChangesBanner, SaveStatus } from './AutosaveUi';

/** Mashinada `version` yo'q (1.4.4): navbat uchun doimiy qiymat; 409 bo'lmaydi. */
const NO_VERSION = 0;

function toValues(v: ClientVehicle): VehicleFormValues {
  return {
    model: v.model,
    year: v.year?.toString() ?? '',
    vehicleTypeCode: v.vehicleTypeCode ?? '',
    mileageKm: v.mileageKm?.toString() ?? '',
    vin: v.vin ?? '',
    plateNumber: v.plateNumber ?? '',
  };
}

const TEXT_FIELDS = ['model', 'year', 'mileageKm', 'vin', 'plateNumber'] as const;

/** Manba 6.4: mashina maydonlari — avtosaqlash bilan (F.11.1); o'chirish tasdiq bilan. */
export function VehicleRow({ clientId, vehicle }: { clientId: string; vehicle: ClientVehicle }) {
  const { t } = useTranslation(['clientCard', 'common']);
  const qc = useQueryClient();
  const invalidate = useInvalidateCard(clientId);
  const { data: settings } = usePublicSettingsQuery();
  const values = useMemo(() => toValues(vehicle), [vehicle]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useDeleteVehicleMutation(clientId);

  const form = useAutosaveForm<VehicleFormValues>({
    entity: VEHICLE_ENTITY,
    id: vehicle.id,
    version: NO_VERSION,
    values,
    normalize: (field, v) => vehicleFieldToServer(field, typeof v === 'string' ? v : ''),
    validate: (patch) => validateVehiclePatch(patch),
    save: async (patch, _version, o) => {
      const next = await cardApi.patchVehicle(vehicle.id, patch as Partial<VehicleInput>, o);
      void invalidate();
      return { version: NO_VERSION, values: toValues(next) };
    },
    refetch: async () => {
      const card = await refetchClientCard(qc, clientId);
      const fresh = card.vehicles.find((v) => v.id === vehicle.id);
      return { version: NO_VERSION, values: fresh ? toValues(fresh) : values };
    },
  });
  const { apply } = form;
  const onApply = useCallback((f: Partial<VehicleFormValues>) => apply(f), [apply]);
  const pending = usePendingChanges<VehicleFormValues>(VEHICLE_ENTITY, vehicle.id, onApply);

  const title = vehicleTitle(vehicle);
  const error = (f: keyof VehicleFormValues) => {
    const key = form.fieldErrors[f];
    return key ? t(key) : undefined;
  };
  const types = (settings?.['vehicles.types'] ?? []).map((v) => ({ value: v.code, label: v.name }));

  const onDelete = () =>
    remove.mutate(vehicle.id, {
      onSuccess: () => {
        setConfirmDelete(false);
        toast.success(t('vehicle.deleted'));
      },
      onError: (e) => toast.error(errorMessage(e)),
    });

  return (
    <section className="client-card__vehicle" aria-label={title}>
      <div className="client-card__vehicle-head" aria-hidden="true">
        <span className="client-card__vehicle-icon">
          <ClientsIcon name="car" />
        </span>
        <span className="client-card__vehicle-title">{title}</span>
      </div>
      {pending.fields && (
        <PendingChangesBanner onApply={pending.apply} onDiscard={pending.discard} />
      )}
      <div className="client-card__rows">
        {TEXT_FIELDS.map((f) => (
          <Field key={f} label={t(`vehicle.field.${f}`)} error={error(f)} required={f === 'model'}>
            <Input
              inputMode={f === 'year' || f === 'mileageKm' ? 'numeric' : undefined}
              value={form.value(f)}
              onChange={(e) => form.set(f, e.target.value)}
            />
          </Field>
        ))}
        <Field label={t('vehicle.field.vehicleTypeCode')} error={error('vehicleTypeCode')}>
          <Select
            value={form.value('vehicleTypeCode')}
            placeholder={t('field.notSelected')}
            options={types}
            onChange={(e) => form.set('vehicleTypeCode', e.target.value, { immediate: true })}
          />
        </Field>
      </div>
      <div className="client-card__vehicle-foot">
        <SaveStatus
          status={form.status}
          serverError={form.serverError}
          onRetry={form.flush}
          label={t('status.vehicleLabel', { model: title })}
        />
        <Button variant="ghost" data-size="sm" onClick={() => setConfirmDelete(true)}>
          {t('vehicle.delete')}
        </Button>
      </div>
      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t('vehicle.deleteTitle')}
        footer={
          <>
            <Button onClick={() => setConfirmDelete(false)}>{t('common:cancel')}</Button>
            <Button variant="danger" loading={remove.isPending} onClick={onDelete}>
              {t('common:delete')}
            </Button>
          </>
        }
      >
        <p>{t('vehicle.deleteConfirm', { model: title })}</p>
      </Dialog>
    </section>
  );
}
