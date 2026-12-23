import {
  lazy,
  type ReactNode,
  type RefObject,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, ScrollRestoration, useMatches, useNavigation } from 'react-router';
import { NavBadgesSync, RingingSlot } from '@/app/layout/featureSlots';
import { RouteGuards, SegmentListRedirect } from '@/app/guards/RouteGuards';
import { Banners } from '@/app/layout/Banners';
import { GlobalFetchIndicator } from '@/app/layout/GlobalFetchIndicator';
import { Sidebar } from '@/app/layout/Sidebar';
import { TopBar } from '@/app/layout/TopBar';
import { loadNamespaces } from '@/i18n';
import { useIsMobile } from '@/lib/useIsMobile';
import { ProgressBar, SkeletonPage } from '@/ui';
// ui/ ning ilova-ichki qismi (Dialog, Menu, Table, Toast, Skeleton, harakat) — ochiq forma
// yuklamaydi (CSS byudjeti 8 KB). shell.css dan OLDIN: bir CSS faylda, qobiq qoidalari ustun.
import '@/ui/widgets.css';
import './shell.css';

// «Mening akkauntim» (F.4.8, manba 3.2) — oyna, marshrut emas. Chunk va til fayli faqat birinchi
// ochilganda (namespace bilan birga: matn xom kalit bo'lib miltillamasin).
const AccountDialog = lazy(async () => {
  const [mod] = await Promise.all([
    import('@/features/auth/AccountDialog'),
    loadNamespaces(['account', 'pwa']).catch(() => undefined),
  ]);
  return mod;
});

/**
 * Sahifa almashganda (eng ichki marshrut o'zgarsa) mazmun yumshoq kiradi: Web Animations API bilan
 * `main` ning opacity si va 4 px siljishi (layout'ga tegmaydi, remount yo'q — sahifa holati saqlanadi). Bir marshrut
 * ichidagi parametr/tab almashishida (`/clients/:id/:tab`) animatsiya yo'q. Orqaga/oldinga ham ishlaydi.
 */
function usePageEnter(): RefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement>(null);
  const matches = useMatches();
  const leaf = matches[matches.length - 1]?.id;
  const prev = useRef(leaf);
  // O'tish chunk/ma'lumot kutdimi (tepada chiziq chiqdi) — unda to'liq fade; keshdan darhol ochilgan
  // sahifa (chunk yuklangan) esa deyarli sezilmas qisqa fade bilan (kechikish hissi bo'lmasin).
  const navigationState = useNavigation().state;
  const waited = useRef(false);
  useEffect(() => {
    if (navigationState !== 'idle') waited.current = true;
  }, [navigationState]);
  useLayoutEffect(() => {
    if (prev.current === leaf) return;
    prev.current = leaf;
    const slow = waited.current;
    waited.current = false;
    const el = ref.current;
    if (!el?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    // B6: mazmun 4 px pastdan ko'tariladi (keshdan — 2 px). `transform` faqat animatsiya davomida
    // (fill yo'q): ichidagi `position: fixed` (FAB) shu vaqtda yashirin — mobile.css `ui-fab-in`.
    el.animate(
      [
        { opacity: slow ? 0.35 : 0.75, transform: `translateY(${slow ? 4 : 2}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: slow ? 200 : 120, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }, [leaf]);
  return ref;
}

/** Sahifa chunk'i/ma'lumoti kutilayotganda eski sahifa joyida qoladi, tepada ingichka chiziq. */
function RouteProgress(): ReactNode {
  const navigation = useNavigation();
  return navigation.state === 'idle' ? null : <ProgressBar fixed />;
}

/**
 * Asosiy ekran (manba 3.1–3.2, F.12.6): chap menyu, yuqori panel, banner'lar (F.10), sahifa va
 * pastki chapdagi «Ma'lumot yuklanmoqda…» (F.5.6), xodim menyusidan «Mening akkauntim» oynasi. Sahifa darajasida `Suspense` (F.14.1);
 * ruxsat/segment/telefon cheklovi `RouteGuards` da — URL o'zgarmaydi (F.7.3).
 */
// Telefon tab paneli o'z CSS'i bilan alohida bo'lak (kompyuterda yuklanmaydi; CSS byudjeti F.16.9).
const MobileTabBar = lazy(() =>
  import('@/app/layout/MobileTabBar').then((m) => ({ default: m.MobileTabBar })),
);

export function Shell(): ReactNode {
  const { t } = useTranslation('common');
  // Oyna bir marta ochilgach joyida qoladi (`open={…}`): yopilganda chiqish animatsiyasi o'ynaydi va
  // yopilish paytidagi ikkinchi bosish fonga tushadi. `key` har ochilishda yangi — ichki holat toza.
  const [account, setAccount] = useState<{ open: boolean; key: number } | null>(null);
  // Telefonda (F.14.4, F.16.23) chap menyu o'rniga pastki tab panel.
  const isMobile = useIsMobile();
  const mainRef = usePageEnter();
  return (
    <div className="shell" data-mobile={isMobile ? 'true' : undefined}>
      {/* A11y: klaviaturada birinchi Tab — menyuni o'tkazib, sahifa mazmuniga (URL o'zgarmaydi). */}
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        {t('skipToContent', { ns: 'shell' })}
      </a>
      {!isMobile && <Sidebar />}
      <div className="shell__main">
        <TopBar onOpenAccount={() => setAccount((a) => ({ open: true, key: (a?.key ?? 0) + 1 }))} />
        <Banners />
        <main ref={mainRef} id="main-content" className="shell__content" tabIndex={-1}>
          {/* Markaziy spinner emas — sahifa skeleti (sidebar/topbar joyida qoladi). */}
          <Suspense fallback={<SkeletonPage label={t('loading')} />}>
            <RouteGuards>
              <Outlet />
            </RouteGuards>
          </Suspense>
        </main>
        <GlobalFetchIndicator />
      </div>
      {isMobile && (
        <Suspense fallback={null}>
          <MobileTabBar
            onOpenAccount={() => setAccount((a) => ({ open: true, key: (a?.key ?? 0) + 1 }))}
          />
        </Suspense>
      )}
      <RouteProgress />
      {/* Oyna aylantirish holati: yangi sahifa tepadan, orqaga/oldinga — eski joyida (F.14). */}
      <ScrollRestoration />
      <SegmentListRedirect />
      {/* Menyu sanoqlari manbai (`GET /badges`, 3.19) — ko'rinmaydi. */}
      <Suspense fallback={null}>
        <NavBadgesSync />
      </Suspense>
      {/* Kiruvchi qo'ng'iroq oynachasi (9.10.3) — jiringlash bo'lsagina ko'rinadi. */}
      <Suspense fallback={null}>
        <RingingSlot />
      </Suspense>
      {account && (
        <Suspense fallback={null}>
          <AccountDialog
            key={account.key}
            open={account.open}
            onClose={() => setAccount((a) => a && { ...a, open: false })}
          />
        </Suspense>
      )}
    </div>
  );
}
