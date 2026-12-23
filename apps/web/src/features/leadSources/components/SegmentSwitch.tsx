import { SEGMENTS } from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { useSegmentSwitch } from '@/app/segmentStore';
import { Segmented } from '@/ui';

/**
 * Dona | Optom almashtirgichi (sozlamalar sarlavhasining o'ngida). Lid manbalari
 * joriy (yuqori panel) segmentida ishlaydi — almashtirgich o'sha segmentni almashtiradi.
 * Huquq yoki ikkinchi segment bo'lmasa chizilmaydi.
 */
export function SegmentSwitch() {
  const { t } = useTranslation(['leadSources', 'shell']);
  const { canSwitch, segment, setSegment } = useSegmentSwitch();
  if (!canSwitch) return null;
  return (
    <Segmented
      label={t('leadSources:segmentLabel')}
      value={segment}
      onChange={setSegment}
      options={SEGMENTS.map((s) => ({ value: s, label: t(`shell:segment.${s}`) }))}
    />
  );
}
