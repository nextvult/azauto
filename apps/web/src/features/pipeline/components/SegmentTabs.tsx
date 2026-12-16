import { SEGMENTS, type Segment } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Tabs } from '@/ui';

/**
 * F.9.5.6: Dona | Optom almashtirgichi — sozlamalar sahifasining o'zida, yuqori panel segmentidan
 * mustaqil. Segment nomlari `shell:segment.*` dan (umumiy). Maket: «Qaysi savdo uchun: Dona | Optom».
 */
export function SegmentTabs({
  value,
  onChange,
}: {
  value: Segment;
  onChange: (segment: Segment) => void;
}) {
  const { t } = useTranslation(['pipeline', 'shell']);
  return (
    <div className="segment-switch">
      <span className="segment-switch__label" aria-hidden="true">
        {t('pipeline:segment.label')}
      </span>
      <Tabs
        variant="segment"
        label={t('pipeline:segment.label')}
        value={value}
        onChange={onChange}
        items={SEGMENTS.map((s) => ({ value: s, label: t(`shell:segment.${s}`) }))}
      />
    </div>
  );
}
