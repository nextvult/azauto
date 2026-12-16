import { SEGMENTS, type Segment } from '@azauto/shared';
import { useCallback } from 'react';
import { create } from 'zustand';
import { settingsKeys } from '@/api/keys';
import { getQueryClient } from '@/api/queryClient';
import { useAuthStore } from '@/auth/authStore';
import { usePermission } from '@/auth/usePermission';
import { usePublicSettingsQuery, type PublicSettings } from '@/app/bootQueries';
import { storage } from '@/lib/storage';
import { emitSegment } from '@/realtime/socket';

// F.9: joriy savdo turi (Dona/Optom).
// - `segment.switch` ruxsati bor xodim (admin) almashtiradi; tanlov shu brauzerda eslab qolinadi (F.9.2).
// - Ruxsati yo'q xodimda segment `user.segment` dan, o'zgarmaydi va `X-Segment` yuborilmaydi (F.9.1).
// - `company.segments` da bitta segment qolsa almashtirgich yo'q va segment doim o'sha (F.9.4).

const DEFAULT_SEGMENT: Segment = 'RETAIL'; // 0.2.1

type SegmentState = { selected: Segment };

const useSegmentStore = create<SegmentState>(() => ({
  selected: storage.get('segment') ?? DEFAULT_SEGMENT,
}));

/**
 * Kompaniyada yoqilgan segmentlar. Public settings hali kelmagan bo'lsa — hammasi
 * (sozlama standarti ham ikkala segment), aks holda saqlangan tanlov bekorga RETAIL'ga sakraydi.
 */
function enabledSegments(settings: PublicSettings | undefined): readonly Segment[] {
  const list = settings?.['company.segments'];
  return list && list.length > 0 ? list : SEGMENTS;
}

/**
 * Admin uchun haqiqiy segment. F.9.4 matni faqat «WHOLESALE o'chiq → doim RETAIL» ni aytadi;
 * umumiy qoida: tanlov yoqilgan segmentlar ichida bo'lmasa — birinchi yoqilgani (RETAIL ustun).
 */
function resolveSwitchable(selected: Segment, enabled: readonly Segment[]): Segment {
  if (enabled.includes(selected)) return selected;
  return enabled.includes(DEFAULT_SEGMENT) ? DEFAULT_SEGMENT : (enabled[0] ?? DEFAULT_SEGMENT);
}

function currentPublicSettings(): PublicSettings | undefined {
  return getQueryClient().getQueryData<PublicSettings>(settingsKeys.public);
}

/**
 * `setSegmentProvider` ga beriladi (apiClient har so'rovda chaqiradi, F.9.3).
 * `segment.switch` bo'lmasa `undefined` — `X-Segment` sarlavhasi umuman yuborilmaydi.
 */
export function getCurrentSegment(): Segment | undefined {
  if (!useAuthStore.getState().permissions.has('segment.switch')) return undefined;
  return resolveSwitchable(
    useSegmentStore.getState().selected,
    enabledSegments(currentPublicSettings()),
  );
}

/**
 * `useSegment()` ning React'siz nusxasi (oldindan yuklash, socket ishlovchilari): admin — tanlangani,
 * boshqalar — `user.segment`. Sessiya (xodim) yo'q bo'lsa `null`.
 */
export function getActiveSegment(): Segment | null {
  const user = useAuthStore.getState().user;
  if (!user) return null;
  return getCurrentSegment() ?? user.segment ?? DEFAULT_SEGMENT;
}

/** Joriy segment: admin — tanlangani; boshqalar — `user.segment` (F.9.1). */
export function useSegment(): Segment {
  return useSegmentSwitch().segment;
}

export function useSegmentSwitch(): {
  canSwitch: boolean;
  segment: Segment;
  setSegment: (s: Segment) => void;
} {
  const hasSwitch = usePermission('segment.switch');
  const userSegment = useAuthStore((s) => s.user?.segment ?? null);
  const selected = useSegmentStore((s) => s.selected);
  const { data: settings } = usePublicSettingsQuery();
  const enabled = enabledSegments(settings);

  const segment: Segment = hasSwitch
    ? resolveSwitchable(selected, enabled)
    : (userSegment ?? DEFAULT_SEGMENT);
  const canSwitch = hasSwitch && enabled.length > 1;

  const setSegment = useCallback(
    (next: Segment) => {
      if (!canSwitch || !enabled.includes(next)) return;
      if (useSegmentStore.getState().selected === next) return;
      useSegmentStore.setState({ selected: next });
      storage.set('segment', next);
      // F.9.5.4 / F.16.3: socket xonasi ham almashsin.
      emitSegment(next);
      // Backend `/settings/public` ni joriy segment bo'yicha beradi, key esa segmentsiz —
      // segmentli sozlamalar (masalan `leads.unsortedEnabled`) yangilansin.
      void getQueryClient().invalidateQueries({ queryKey: settingsKeys.public });
    },
    [canSwitch, enabled],
  );

  return { canSwitch, segment, setSegment };
}

/** Test va `resetAppState` uchun: saqlangan tanlovni qaytadan o'qiydi. */
export function resetSegmentStore(selected?: Segment): void {
  useSegmentStore.setState({ selected: selected ?? storage.get('segment') ?? DEFAULT_SEGMENT });
}

/** `resetAppState` avtomatik chaqiradi (storage hali tozalanmagan bo'lishi mumkin — standartga qaytadi). */
export function resetForTests(): void {
  useSegmentStore.setState({ selected: DEFAULT_SEGMENT });
}
