import { useTranslation } from 'react-i18next';
import { Button, Field, Input, Select, type SelectOption } from '@/ui';
import {
  INTERVENTION_KINDS,
  type InterventionFilterState,
  type InterventionKind,
} from '../interventions';

type Props = {
  value: InterventionFilterState;
  /** Xodim va mas'ul filtrlari: `null` — `GET /users` ruxsati yo'q (filtrlar ko'rinmaydi). */
  users: { id: string; name: string }[] | null;
  onChange: (patch: Partial<InterventionFilterState>) => void;
  onReset: () => void;
  canReset: boolean;
};

/** Aralashuvlar jurnali filtrlari (URL'da): xodim, mas'ul, harakat, sana oralig'i. */
export function InterventionFilters({ value, users, onChange, onReset, canReset }: Props) {
  const { t } = useTranslation('interventions');

  const userOptions = (selected: string | undefined): SelectOption[] => {
    const out: SelectOption[] = (users ?? []).map((u) => ({ value: u.id, label: u.name }));
    // URL'dagi, ro'yxatda yo'q xodim ham tanlangan ko'rinsin.
    if (users && selected && !users.some((u) => u.id === selected)) {
      out.push({ value: selected, label: t('user.unknown') });
    }
    return out;
  };
  const kindOptions: SelectOption[] = INTERVENTION_KINDS.map((k) => ({
    value: k,
    label: t(`kind.${k}`),
  }));

  return (
    <form
      role="search"
      className="audit-filters"
      aria-label={t('filters.title')}
      onSubmit={(e) => e.preventDefault()}
    >
      {users && (
        <>
          <Field label={t('filters.user')}>
            <Select
              options={userOptions(value.userId)}
              placeholder={t('filters.all')}
              value={value.userId ?? ''}
              onChange={(e) => onChange({ userId: e.target.value || undefined })}
            />
          </Field>
          <Field label={t('filters.owner')}>
            <Select
              options={userOptions(value.ownerId)}
              placeholder={t('filters.all')}
              value={value.ownerId ?? ''}
              onChange={(e) => onChange({ ownerId: e.target.value || undefined })}
            />
          </Field>
        </>
      )}
      <Field label={t('filters.kind')}>
        <Select
          options={kindOptions}
          placeholder={t('filters.all')}
          value={value.kind ?? ''}
          onChange={(e) =>
            onChange({ kind: (e.target.value || undefined) as InterventionKind | undefined })
          }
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
        <Button variant="ghost" className="audit-filters__reset" onClick={onReset}>
          {t('filters.reset')}
        </Button>
      )}
    </form>
  );
}
