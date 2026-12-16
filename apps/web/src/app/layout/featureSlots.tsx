import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { setNavBadges } from '@/app/navBadges';
import { loadNamespaces } from '@/i18n';

// Shell'da doim turadigan feature komponentlari (lazy, F.3.1: `app` `features` ni statik import
// qilmaydi). Slot/registr ulanishlari esa `app/featureWiring.tsx` da.

/** `TopBar.slots.notifications`: qo'ng'iroq va bildirishnomalar oynasi (manba 3.2, 3.5). */
export const NotificationsSlot = lazy(async () => {
  const [m] = await Promise.all([
    import('@/features/notifications'),
    loadNamespaces(['notifications', 'pwa']).catch(() => undefined),
  ]);
  return { default: m.NotificationsPanel };
});

/** Menyu sanoqlari manbai (3.19): bitta `GET /badges` → `app/navBadges.ts`. */
const BadgesSource = lazy(async () => {
  const m = await import('@/features/notifications');
  function BadgesSourceInner(): ReactNode {
    const { data } = m.useBadges();
    useEffect(() => {
      setNavBadges(data ?? {}, 'badges');
    }, [data]);
    // Chiqishda (Shell yopiladi) eski sanoqlar qolmasin.
    useEffect(() => () => setNavBadges({}, 'badges'), []);
    return null;
  }
  return { default: BadgesSourceInner };
});

/**
 * «Yangi kelganlar» menyu sanog'i (tz/12 F.8.2: `board.unsortedCount`): `GET /badges` da bu kalit
 * yo'q, shuning uchun deals feature'ining hook'i (doska javobidan, `deal.*` hodisalari bilan).
 */
export const UNSORTED_BADGE_KEY = 'dealsUnsorted';
const UnsortedSource = lazy(async () => {
  const m = await import('@/features/deals/unsorted/unsortedCount');
  function UnsortedSourceInner(): ReactNode {
    const n = m.useUnsortedCount();
    useEffect(() => {
      setNavBadges(n === undefined ? {} : { [UNSORTED_BADGE_KEY]: n }, 'unsorted');
    }, [n]);
    useEffect(() => () => setNavBadges({}, 'unsorted'), []);
    return null;
  }
  return { default: UnsortedSourceInner };
});

/** Menyu sanoqlari manbalari: Shell ichida chiziladi (faqat kirgan xodimda), hech narsa ko'rsatmaydi. */
export function NavBadgesSync(): ReactNode {
  return (
    <>
      <Suspense fallback={null}>
        <BadgesSource />
      </Suspense>
      <Suspense fallback={null}>
        <UnsortedSource />
      </Suspense>
    </>
  );
}
