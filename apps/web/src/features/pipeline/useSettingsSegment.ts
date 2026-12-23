import type { Segment } from '@azauto/shared';
import { useState } from 'react';
import { useSegmentSwitch } from '@/app/segmentStore';

/**
 * Sozlamalar sahifasining o'z segmenti (F.9.5.6): yuqori panel tanlovidan boshlanadi, keyin undan
 * mustaqil. Almashtirish huquqi (`segment.switch`, kamida ikki segment yoqilgan) bo'lmasa — xodimning
 * o'z segmenti, almashtirgich yo'q.
 */
export function useSettingsSegment(): {
  segment: Segment;
  canSwitch: boolean;
  setSegment: (s: Segment) => void;
} {
  const { canSwitch, segment: global } = useSegmentSwitch();
  const [picked, setPicked] = useState<Segment | null>(null);
  return {
    segment: canSwitch ? (picked ?? global) : global,
    canSwitch,
    setSegment: setPicked,
  };
}
