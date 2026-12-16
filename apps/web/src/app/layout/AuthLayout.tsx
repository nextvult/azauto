import { type ReactNode, useEffect } from 'react';
import { Outlet } from 'react-router';
import { Banners } from '@/app/layout/Banners';
import { preloadWhenIdle } from '@/app/layout/navPreload';
import { getNavItems, HOME_PATH } from '@/app/router';
import { useDocumentMeta, useRouteTitle } from '@/app/useDocumentMeta';
// ui/ ning ilova-ichki qismi (Dialog, Menu, Tabs, Table, Toast, Skeleton, harakat) — ochiq forma
// yuklamaydi (CSS byudjeti 8 KB). shell.css dan OLDIN: bir CSS faylda, qobiq qoidalari ustun.
import '@/ui/widgets.css';
import './shell.css';

/**
 * Kirish sahifasi qobig'i (F.4.8). Tema `<html data-theme>` dan (F.12.2: login ham hisobga oladi).
 * Banner'lar shu yerda ham: internet yo'qligi kirishda ham ko'rinsin (F.10).
 */
export function AuthLayout(): ReactNode {
  // Tab sarlavhasi: «Kirish — <VITE_APP_NAME>» (kompaniya nomi sozlamasi kirishdan oldin o'qilmaydi).
  useDocumentMeta({ title: useRouteTitle() });
  // Login → bosh sahifa: parol yozilayotganda bosh sahifa chunk'i va tili bo'sh vaqtda oldindan
  // yuklanadi — kirgach oq ekran/kutish yo'q.
  useEffect(() => {
    const home = getNavItems().find((i) => i.path === HOME_PATH);
    return preloadWhenIdle(home ? [home.handle] : [], 300);
  }, []);
  return (
    <div className="auth-layout">
      <Banners />
      <main className="auth-layout__content">
        <Outlet />
      </main>
    </div>
  );
}
