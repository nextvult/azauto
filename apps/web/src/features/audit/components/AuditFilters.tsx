import { useTranslation } from 'react-i18next';
import { Button, Field, Input, Select, type SelectOption } from '@/ui';
import type { AuditFilterState } from '../filters';
import { isKnownAction, isKnownEntityType, KNOWN_ACTIONS, KNOWN_ENTITY_TYPES } from '../types';

type Props = {
  value: AuditFilterState;
  /** Xodim filtri: `null` — ruxsat yo'q (filtr ko'rinmaydi). */
  actors: { id: string; name: string }[] | null;
  entityIdInput: string;
  onEntityIdInput: (v: string) => void;
  onChange: (patch: Partial<AuditFilterState>) => void;
  onReset: () => void;
  canReset: boolean;
};

export function AuditFilters({
  value,
  actors,
  entityIdInput,
  onEntityIdInput,
  onChange,
  onReset,
  canReset,
}: Props) {
  const { t } = useTranslation('audit');

  const actionOptions: SelectOption[] = KNOWN_ACTIONS.map((code) => ({
    value: code,
    label: t(`actions.${code}`),
  }));
  // URL'dagi noma'lum kod ham tanlangan ko'rinsin (xom).
  if (value.action && !isKnownAction(value.action)) {
    actionOptions.push({ value: value.action, label: value.action });
  }
  const entityOptions: SelectOption[] = KNOWN_ENTITY_TYPES.map((type) => ({
    value: type,
    label: t(`entities.${type}`),
  }));
  if (value.entityType && !isKnownEntityType(value.entityType)) {
    entityOptions.push({ value: value.entityType, label: value.entityType });
  }
  const actorOptions: SelectOption[] = (actors ?? []).map((a) => ({ value: a.id, label: a.name }));
  if (actors && value.actorId && !actors.some((a) => a.id === value.actorId)) {
    actorOptions.push({ value: value.actorId, label: t('actor.unknown') });
  }

  return (
    <form
      role="search"
      aria-label={t('filters.title')}
      onSubmit={(e) => e.preventDefault()}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 'var(--space-3)',
        alignItems: 'flex-end',
        marginBottom: 'var(--space-4)',
      }}
    >
      {actors && (
        <Field label={t('filters.actor')}>
          <Select
            options={actorOptions}
            placeholder={t('filters.all')}
            value={value.actorId ?? ''}
            onChange={(e) => onChange({ actorId: e.target.value || undefined })}
          />
        </Field>
      )}
      <Field label={t('filters.action')}>
        <Select
          options={actionOptions}
          placeholder={t('filters.all')}
          value={value.action ?? ''}
          onChange={(e) => onChange({ action: e.target.value || undefined })}
        />
      </Field>
      <Field label={t('filters.entityType')}>
        <Select
          options={entityOptions}
          placeholder={t('filters.all')}
          value={value.entityType ?? ''}
          onChange={(e) => onChange({ entityType: e.target.value || undefined })}
        />
      </Field>
      <Field label={t('filters.entityId')}>
        <Input
          value={entityIdInput}
          maxLength={100}
          onChange={(e) => onEntityIdInput(e.target.value)}
        />
      </Field>
      <Field label={t('filters.from')}>
        <Input
          type="date"
          value={value.from ?? ''}
          max={value.to}
          onChange={(e) => onChange({ from: e.target.value || undefined })}
        />
      </Field>
      <Field label={t('filters.to')}>
        <Input
          type="date"
          value={value.to ?? ''}
          min={value.from}
          onChange={(e) => onChange({ to: e.target.value || undefined })}
        />
      </Field>
      {canReset && (
        <Button variant="ghost" onClick={onReset}>
          {t('filters.reset')}
        </Button>
      )}
    </form>
  );
}
