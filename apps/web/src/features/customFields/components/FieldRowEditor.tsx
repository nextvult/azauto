import { CUSTOM_FIELD_TYPES, type CustomFieldType, type Segment } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input, Select } from '@/ui';
import { LIMITS, type FieldRow } from '../model';
import { OptionsEditor } from './OptionsEditor';

type Props = {
  row: FieldRow;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  /** Kompaniyada ikkala segment yoqilgan bo'lsa (`company.segments`, F.9.4) — segment tanlovi. */
  showSegment: boolean;
  onChange: (patch: Partial<FieldRow>) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  error: (key: 'name' | 'options') => string | undefined;
};

const SEGMENT_VALUES: ReadonlyArray<Segment | ''> = ['', 'RETAIL', 'WHOLESALE'];

/** Bitta maydon qatori (manba 4.10): nomi, turi, segment, variantlar, ↑ ↓ tartib, ✕ o'chirish. */
export function FieldRowEditor({
  row,
  index,
  isFirst,
  isLast,
  showSegment,
  onChange,
  onMove,
  onRemove,
  error,
}: Props) {
  const { t } = useTranslation('customFields');
  const n = index + 1;
  return (
    <fieldset className="cf-row">
      <legend>{t('row.legend', { n })}</legend>
      <Field label={t('row.name')} error={error('name')}>
        <Input
          value={row.name}
          maxLength={LIMITS.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </Field>
      <Field label={t('row.type')}>
        <Select
          value={row.type}
          options={CUSTOM_FIELD_TYPES.map((v) => ({ value: v, label: t(`type.${v}`) }))}
          onChange={(e) => onChange({ type: e.target.value as CustomFieldType })}
        />
      </Field>
      {showSegment && (
        <Field label={t('row.segment')}>
          <Select
            value={row.segment ?? ''}
            options={SEGMENT_VALUES.map((v) => ({
              value: v,
              label: t(v ? `segment.${v}` : 'segment.both'),
            }))}
            onChange={(e) => onChange({ segment: (e.target.value || null) as Segment | null })}
          />
        </Field>
      )}
      {row.type === 'SELECT' && (
        <OptionsEditor
          options={row.options}
          onChange={(options) => onChange({ options })}
          error={error('options')}
        />
      )}
      <div className="cf-row__actions">
        <Button
          variant="ghost"
          aria-label={t('row.upLabel', { n })}
          disabled={isFirst}
          onClick={() => onMove(-1)}
        >
          {t('row.up')}
        </Button>
        <Button
          variant="ghost"
          aria-label={t('row.downLabel', { n })}
          disabled={isLast}
          onClick={() => onMove(1)}
        >
          {t('row.down')}
        </Button>
        <Button variant="ghost" aria-label={t('row.removeLabel', { n })} onClick={onRemove}>
          {t('row.remove')}
        </Button>
      </div>
    </fieldset>
  );
}
