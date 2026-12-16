import type { ReactNode } from 'react';
import { Outlet } from 'react-router';
import { Banners } from '@/app/layout/Banners';
import { useDocumentMeta, useRouteTitle } from '@/app/useDocumentMeta';
import './shell.css';

/**
 * Kirish sahifasi qobig'i (F.4.8). Tema `<html data-theme>` dan (F.12.2: login ham hisobga oladi).
 * Banner'lar shu yerda ham: internet yo'qligi kirishda ham ko'rinsin (F.10).
 */
export function AuthLayout(): ReactNode {
  // Tab sarlavhasi: «Kirish — <VITE_APP_NAME>» (kompaniya nomi sozlamasi kirishdan oldin o'qilmaydi).
  useDocumentMeta({ title: useRouteTitle() });
  return (
    <div className="auth-layout">
      <Banners />
      <main className="auth-layout__content">
        <Outlet />
      </main>
    </div>
  );
}
