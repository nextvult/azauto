import type { Segment } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Badge, Field, Select } from '@/ui';

/** «Bo'lim: Dona/Optom» (manba 4.13, 4.23). */
export function SegmentField({
  value,
  onChange,
}: {
  value: Segment;
  onChange: (s: Segment) => void;
}) {
  const { t } = useTranslation('integrations');
  return (
    <Field label={t('col.segment')}>
      <Select
        value={value}
        options={[
          { value: 'RETAIL', label: t('segment.RETAIL') },
          { value: 'WHOLESALE', label: t('segment.WHOLESALE') },
        ]}
        onChange={(e) => onChange(e.currentTarget.value as Segment)}
      />
    </Field>
  );
}

export function YesNo({ value }: { value: boolean }) {
  const { t } = useTranslation('common');
  return (
    <Badge tone={value ? 'success' : 'neutral'} dot>
      {value ? t('yes') : t('no')}
    </Badge>
  );
}
