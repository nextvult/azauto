import { lazy, useEffect, type ReactNode } from 'react';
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

/**
 * Menyu sanoqlari manbai (3.19): bitta `GET /badges` → `app/navBadges.ts`. Shell ichida chiziladi
 * (faqat kirgan xodimda), hech narsa ko'rsatmaydi.
 */
export const NavBadgesSync = lazy(async () => {
  const m = await import('@/features/notifications');
  function NavBadgesSyncInner(): ReactNode {
    const { data } = m.useBadges();
    useEffect(() => {
      setNavBadges(data ?? {});
    }, [data]);
    // Chiqishda (Shell yopiladi) eski sanoqlar qolmasin.
    useEffect(() => () => setNavBadges({}), []);
    return null;
  }
  return { default: NavBadgesSyncInner };
});
