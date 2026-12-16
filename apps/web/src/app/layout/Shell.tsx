import { lazy, type ReactNode, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';
import { NavBadgesSync } from '@/app/layout/featureSlots';
import { RouteGuards, SegmentListRedirect } from '@/app/guards/RouteGuards';
import { Banners } from '@/app/layout/Banners';
import { GlobalFetchIndicator } from '@/app/layout/GlobalFetchIndicator';
import { Sidebar } from '@/app/layout/Sidebar';
import { TopBar } from '@/app/layout/TopBar';
import { loadNamespaces } from '@/i18n';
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
 * Asosiy ekran (manba 3.1–3.2, F.12.6): chap menyu, yuqori panel, banner'lar (F.10), sahifa va
 * pastki chapdagi «Ma'lumot yuklanmoqda…» (F.5.6), xodim menyusidan «Mening akkauntim» oynasi. Sahifa darajasida `Suspense` (F.14.1);
 * ruxsat/segment/telefon cheklovi `RouteGuards` da — URL o'zgarmaydi (F.7.3).
 */
export function Shell(): ReactNode {
  const { t } = useTranslation('common');
  const [accountOpen, setAccountOpen] = useState(false);
  // Telefonda (F.14.4) menyu ikonka ustuni bo'lib qoladi (maket, manba 3.10) — `Sidebar` o'zi biladi.
  const isMobile = useIsMobile();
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
      <Sidebar />
      <div className="shell__main">
        <TopBar onOpenAccount={() => setAccountOpen(true)} />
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
