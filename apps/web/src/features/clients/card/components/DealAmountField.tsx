import { moneyField } from '@azauto/shared';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, Input } from '@/ui';
import type { ClientCardDeal } from '../../types';
import { cardApi } from '../api';
import { useInvalidateCard } from '../queries';
import type { DealFormValues } from '../types';
import { useAutosaveForm } from '../useAutosaveForm';
import { usePendingChanges } from '../usePendingChanges';
import { PendingChangesBanner, SaveStatus } from './AutosaveUi';

export const DEAL_ENTITY = 'deal';

const toValues = (d: { amount: string | null }): DealFormValues => ({ amount: d.amount ?? '' });

/** Manba 6.3 «Summa»: murojaat summasi, avtosaqlash `PATCH /deals/:id` bilan (1.7.6, F.11). */
export function DealAmountField({ clientId, deal }: { clientId: string; deal: ClientCardDeal }) {
  const { t } = useTranslation('clientCard');
  const invalidate = useInvalidateCard(clientId, { deals: true });
  const values = useMemo(() => toValues(deal), [deal]);

  const form = useAutosaveForm<DealFormValues>({
    entity: DEAL_ENTITY,
    id: deal.id,
    version: deal.version,
    values,
    normalize: (_field, v) => (typeof v === 'string' ? v.trim() : v),
    validate: (patch) =>
      patch.amount && !moneyField.safeParse(patch.amount).success
        ? { amount: 'validation.money' }
        : null,
    save: async (patch, version, o) => {
      const amount = patch.amount ? patch.amount : null;
      const next = await cardApi.patchDeal(deal.id, { amount, version }, o);
      void invalidate();
      return { version: next.version, values: toValues(next) };
    },
    refetch: async () => {
      const next = await cardApi.getDeal(deal.id);
      return { version: next.version, values: toValues(next) };
    },
  });
  const { apply } = form;
  const onApply = useCallback((f: Partial<DealFormValues>) => apply(f), [apply]);
  const pending = usePendingChanges<DealFormValues>(DEAL_ENTITY, deal.id, onApply);
  const error = form.fieldErrors.amount;

  return (
    <div className="client-card__deal-amount">
      {pending.fields && (
        <PendingChangesBanner onApply={pending.apply} onDiscard={pending.discard} />
      )}
      <Field label={t('deal.amount')} error={error ? t(error) : undefined}>
        <Input
          inputMode="decimal"
          placeholder="—"
          value={form.value('amount')}
          onChange={(e) => form.set('amount', e.target.value)}
        />
      </Field>
      <SaveStatus
        status={form.status}
        serverError={form.serverError}
        onRetry={form.flush}
        label={t('status.dealLabel')}
      />
    </div>
  );
}
