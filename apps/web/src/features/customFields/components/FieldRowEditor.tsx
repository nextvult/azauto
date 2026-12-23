import { CUSTOM_FIELD_TYPES, type CustomFieldType, type Segment } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Button, Field, Input, Select } from '@/ui';
import { CfIcon } from '../icons';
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
  /** E-08: «Maydon qo'shish» bilan yaratilgan qator — paydo bo'lganda fokus nomiga o'tadi. */
  autoFocus?: boolean;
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
  autoFocus,
}: Props) {
  const { t } = useTranslation('customFields');
  const n = index + 1;
  return (
    <fieldset className="cf-row" data-segment={showSegment || undefined}>
      <legend className="cf-row__legend">{t('row.legend', { n })}</legend>
      <span className="cf-row__n" aria-hidden="true">
        {n}
      </span>
      <Field label={t('row.name')} error={error('name')}>
        <Input
          autoFocus={autoFocus}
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
      <div className="cf-row__actions settings-icon-actions">
        <Button
          variant="ghost"
          data-size="sm"
          data-icon-only=""
          aria-label={t('row.upLabel', { n })}
          disabled={isFirst}
          onClick={() => onMove(-1)}
        >
          <CfIcon name="up" />
        </Button>
        <Button
          variant="ghost"
          data-size="sm"
          data-icon-only=""
          aria-label={t('row.downLabel', { n })}
          disabled={isLast}
          onClick={() => onMove(1)}
        >
          <CfIcon name="down" />
        </Button>
        <Button
          variant="ghost"
          data-size="sm"
          data-icon-only=""
          className="settings-danger-icon"
          aria-label={t('row.removeLabel', { n })}
          onClick={onRemove}
        >
          <CfIcon name="close" />
        </Button>
      </div>
      {row.type === 'SELECT' && (
        <OptionsEditor
          options={row.options}
          fieldName={row.name.trim() || t('row.legend', { n })}
          onChange={(options) => onChange({ options })}
          error={error('options')}
        />
      )}
    </fieldset>
  );
}
