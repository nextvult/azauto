import { SEGMENTS } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { useSegmentSwitch } from '@/app/segmentStore';
import { Tabs } from '@/ui';

/**
 * Maket «Qaysi savdo uchun: Dona | Optom» (sozlamalar sarlavhasining o'ngida). Lid manbalari
 * joriy (yuqori panel) segmentida ishlaydi — almashtirgich o'sha segmentni almashtiradi.
 * Huquq yoki ikkinchi segment bo'lmasa chizilmaydi.
 */
export function SegmentSwitch() {
  const { t } = useTranslation(['leadSources', 'shell']);
  const { canSwitch, segment, setSegment } = useSegmentSwitch();
  if (!canSwitch) return null;
  return (
    <div className="segment-switch">
      <span className="segment-switch__label" aria-hidden="true">
        {t('leadSources:segmentLabel')}
      </span>
      <Tabs
        variant="segment"
        label={t('leadSources:segmentLabel')}
        value={segment}
        onChange={setSegment}
        items={SEGMENTS.map((s) => ({ value: s, label: t(`shell:segment.${s}`) }))}
      />
    </div>
  );
}
