import { type ReactNode, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';
import { RouteGuards, SegmentListRedirect } from '@/app/guards/RouteGuards';
import { Banners } from '@/app/layout/Banners';
import { GlobalFetchIndicator } from '@/app/layout/GlobalFetchIndicator';
import { Sidebar } from '@/app/layout/Sidebar';
import { TopBar } from '@/app/layout/TopBar';
import { Spinner } from '@/ui';
import './shell.css';

/**
 * Asosiy ekran (manba 3.1–3.2, F.12.6): chap menyu, yuqori panel, banner'lar (F.10), sahifa va
 * pastki chapdagi «Ma'lumot yuklanmoqda…» (F.5.6). Sahifa darajasida `Suspense` (F.14.1);
 * ruxsat/segment/telefon cheklovi `RouteGuards` da — URL o'zgarmaydi (F.7.3).
 */
export function Shell(): ReactNode {
  const { t } = useTranslation('common');
  return (
    <div className="shell">
      <Sidebar />
      <div className="shell__main">
        <TopBar />
        <Banners />
        <main className="shell__content">
          <Suspense fallback={<Spinner label={t('loading')} />}>
            <RouteGuards>
              <Outlet />
            </RouteGuards>
          </Suspense>
        </main>
        <GlobalFetchIndicator />
      </div>
      <SegmentListRedirect />
    </div>
  );
}
