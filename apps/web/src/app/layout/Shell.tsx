import { lazy, type ReactNode, Suspense, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router';
import { NavBadgesSync } from '@/app/layout/featureSlots';
import { RouteGuards, SegmentListRedirect } from '@/app/guards/RouteGuards';
import { Banners } from '@/app/layout/Banners';
import { GlobalFetchIndicator } from '@/app/layout/GlobalFetchIndicator';
import { Sidebar } from '@/app/layout/Sidebar';
import { TopBar } from '@/app/layout/TopBar';
import { loadNamespaces } from '@/i18n';
import { useEscStack } from '@/lib/hotkeys';
import { useIsMobile } from '@/lib/useIsMobile';
import { Spinner } from '@/ui';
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
 * Telefonda (F.14.4) yon menyu ustun emas, yuqori paneldagi tugma bilan ochiladigan ustki panel:
 * kontent to'liq kenglikda. Fon bosilganda, Esc da va marshrut almashganda yopiladi; ochiq paytda
 * fon aylanmaydi va bosilmaydi (`inert`), yopilganda fokus tugmaga qaytadi.
 */
function useNavDrawer(isMobile: boolean) {
  const [requested, setRequested] = useState(false);
  // Kompyuter kengligiga o'tilsa panel tushunchasi yo'q — holat o'z-o'zidan yopiq.
  const open = isMobile && requested;
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = () => setRequested(false);

  // Marshrut almashganda yopiladi (render paytida — effektsiz, ortiqcha chizishsiz).
  const { pathname } = useLocation();
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setRequested(false);
  }

  useEscStack(close, open);

  // Fon aylanmasin (iOS'da ham: `html` darajasida).
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = prev;
    };
  }, [open]);

  // Yopilganda fokus ochgan tugmaga qaytadi.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) wasOpen.current = true;
    else if (wasOpen.current) {
      wasOpen.current = false;
      buttonRef.current?.focus();
    }
  }, [open]);

  return { open, id, buttonRef, close, toggle: () => setRequested((v) => !v) };
}

/**
 * Asosiy ekran (manba 3.1–3.2, F.12.6): chap menyu, yuqori panel, banner'lar (F.10), sahifa va
 * pastki chapdagi «Ma'lumot yuklanmoqda…» (F.5.6), xodim menyusidan «Mening akkauntim» oynasi. Sahifa darajasida `Suspense` (F.14.1);
 * ruxsat/segment/telefon cheklovi `RouteGuards` da — URL o'zgarmaydi (F.7.3).
 */
export function Shell(): ReactNode {
  const { t } = useTranslation('common');
  const [accountOpen, setAccountOpen] = useState(false);
  const isMobile = useIsMobile();
  const drawer = useNavDrawer(isMobile);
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
      {drawer.open && (
        // Fon: bosilsa panel yopiladi (klaviaturada Esc — shuning uchun ekran o'qish moslamasidan yashirin).
        <div className="shell__backdrop" aria-hidden="true" onClick={drawer.close} />
      )}
      <Sidebar
        drawer={isMobile ? { id: drawer.id, open: drawer.open, onClose: drawer.close } : undefined}
      />
      <div className="shell__main" inert={drawer.open}>
        <TopBar
          onOpenAccount={() => setAccountOpen(true)}
          navToggle={
            isMobile
              ? {
                  controls: drawer.id,
                  open: drawer.open,
                  onToggle: drawer.toggle,
                }
              : undefined
          }
          navToggleRef={drawer.buttonRef}
        />
        <Banners />
        <main id="main-content" className="shell__content" tabIndex={-1}>
          <Suspense fallback={<Spinner label={t('loading')} />}>
            <RouteGuards>
              <Outlet />
            </RouteGuards>
          </Suspense>
        </main>
        <GlobalFetchIndicator />
      </div>
      <SegmentListRedirect />
      {/* Menyu sanoqlari manbai (`GET /badges`, 3.19) — ko'rinmaydi. */}
      <Suspense fallback={null}>
        <NavBadgesSync />
      </Suspense>
      {accountOpen && (
        <Suspense fallback={null}>
          <AccountDialog open onClose={() => setAccountOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
