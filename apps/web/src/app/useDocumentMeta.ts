import { useEffect, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useMatches } from 'react-router';
import { useTheme } from '@/app/preferences';
import type { RouteHandle } from '@/app/routePage';

// Brauzer tabi sarlavhasi va `<meta name="theme-color">` (index.html bilan birga, SEO/a11y).
// Sarlavha: «Sahifa nomi — Kompaniya nomi». Kompaniya nomi sozlamadan (A.1.2); kirishdan oldin
// (sozlama o'qilmaydi) — ilova nomi (`VITE_APP_NAME`). O'qilmaganlar soni QO'SHILMAYDI.
// `<html lang>` ni i18n o'zi yangilaydi (`@/i18n` `setLocale`).

export const TITLE_SEPARATOR = ' — ';

/**
 * Zaxira nom — `index.html` dagi `og:title` (build vaqtida `VITE_APP_NAME`, F.16.6). `<title>` dan
 * emas: u ish vaqtida o'zgaradi.
 */
function appName(): string {
  if (typeof document === 'undefined') return '';
  return document.querySelector<HTMLMetaElement>('meta[property="og:title"]')?.content ?? '';
}

/** Bo'sh qismlarsiz va ketma-ket takrorlarsiz («CRM — CRM» emas). */
export function formatDocumentTitle(parts: ReadonlyArray<string | null | undefined>): string {
  const out: string[] = [];
  for (const raw of parts) {
    const p = raw?.trim();
    if (p && p !== out[out.length - 1]) out.push(p);
  }
  return out.join(TITLE_SEPARATOR);
}

// Sahifa ichidagi aniq nom (masalan mijoz kartasida mijoz ismi) — marshrut sarlavhasi o'rniga.
let override: string | null = null;
const listeners = new Set<() => void>();
function setOverride(next: string | null): void {
  if (override === next) return;
  override = next;
  for (const l of listeners) l();
}
function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/**
 * Sahifa (feature) o'z obyekti nomini tab sarlavhasiga qo'yadi: `useDocumentTitleOverride(card.name)`.
 * Sahifa yopilganda marshrut sarlavhasi qaytadi.
 */
export function useDocumentTitleOverride(name: string | null | undefined): void {
  const value = name?.trim() || null;
  useEffect(() => {
    if (!value) return;
    setOverride(value);
    return () => {
      if (override === value) setOverride(null);
    };
  }, [value]);
}

/** Eng chuqur marshrut `handle.title` (i18n kaliti) tarjimasi; yo'q bo'lsa bo'sh satr. */
export function useRouteTitle(): string {
  const { t } = useTranslation();
  const matches = useMatches();
  let key: string | null = null;
  for (const m of matches) {
    const h = m.handle as RouteHandle | undefined;
    if (h?.title) key = h.title;
  }
  return key ? t(key) : '';
}

/**
 * Tab sarlavhasi va brauzer paneli rangi. Shell (TopBar) va AuthLayout chaqiradi.
 * `title` — tarjima qilingan sahifa nomi; `company` — sozlamadagi nom (bo'lmasa `index.html` dagi ilova nomi).
 */
export function useDocumentMeta(opts: { title: string; company?: unknown }): void {
  const custom = useSyncExternalStore(
    subscribe,
    () => override,
    () => null,
  );
  const company =
    typeof opts.company === 'string' && opts.company.trim() ? opts.company : appName();
  const next = formatDocumentTitle([custom ?? opts.title, company]);
  useEffect(() => {
    if (next) document.title = next;
  }, [next]);

  const { theme } = useTheme();
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const color = getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim();
    if (meta && color) meta.content = color;
  }, [theme]);
}
