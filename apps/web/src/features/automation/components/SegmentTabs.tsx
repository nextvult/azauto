import { SEGMENTS, type Segment } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSegmentSwitch } from '@/app/segmentStore';
import { Tabs } from '@/ui';

/**
 * Manba 4: «Dona | Optom almashtirgichi Avtoxabarlar bo'limi uchun ham» (F.9.5.6): sahifaning o'z
 * segmenti, yuqori panel tanlovidan boshlanadi. `segment.switch` bo'lmasa — xodimning o'z segmenti.
 */
export function usePageSegment() {
  const { canSwitch, segment: global } = useSegmentSwitch();
  const [picked, setPicked] = useState<Segment | null>(null);
  return { segment: canSwitch ? (picked ?? global) : global, canSwitch, setSegment: setPicked };
}

export function SegmentTabs({
  value,
  onChange,
}: {
  value: Segment;
  onChange: (s: Segment) => void;
}) {
  const { t } = useTranslation(['automation', 'shell']);
  return (
    <Tabs
      variant="segment"
      label={t('automation:segment.label')}
      value={value}
      onChange={onChange}
      items={SEGMENTS.map((s) => ({ value: s, label: t(`shell:segment.${s}`) }))}
    />
  );
}
