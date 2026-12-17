/**
 * Yuqori paneldagi global qidiruv (D-02): sahifalar (menyu va ichki sahifalar, ruxsat bo'yicha, lokal
 * filtr) va mijozlar (`GET /clients?q=`, 250 ms debounce, `keepPreviousData`). Ko'rinish —
 * `role="combobox"` + `listbox` (WAI-ARIA combobox), klaviatura TopBar'da: ↑/↓, Enter, Esc.
 * Mijozlar so'rovi `features/clients` ni import qilmaydi (qatlam qoidasi): umumiy `api` orqali.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { checkAccessAll } from '@/app/guards/access';
import { getSearchablePages, useNavItems } from '@/app/router';
import { useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { i18n, loadNamespaces } from '@/i18n';
import { toApiSearch } from '@/lib/searchTerm';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { useIsMobile } from '@/lib/useIsMobile';
import { globalSearchKeys } from './keys';

const SEARCH_MIN_CHARS = 2;
const SEARCH_DEBOUNCE_MS = 250;
const MAX_PAGES = 6;
const MAX_CLIENTS = 5;
/** Kirish/ochiq forma sahifalari Shell ichidan qidirilmaydi. */
const EXCLUDED = /^\/(login|f)(\/|$)/;
const CLIENTS_PATH = '/clients';

type ClientHit = { id: string; name: string; primaryPhone: string | null };

export type SearchOption =
  | { kind: 'page'; id: string; path: string; label: string }
  | { kind: 'client'; id: string; path: string; label: string; hint: string | null }
  | { kind: 'allClients'; id: string; path: string; label: string };

const norm = (s: string) =>
  s
    .toLocaleLowerCase()
    .replace(/[ʻʼ‘’`']/g, "'")
    .trim();

/** Ruxsat bo'yicha ochiladigan sahifalar (sarlavha tarjimasi bilan). */
function useAccessiblePages(enabled: boolean): Array<{ path: string; label: string }> {
  const permissions = useAuthStore((s) => s.permissions);
  const segment = useSegment();
  const isMobile = useIsMobile();
  const { t } = useTranslation('nav');
  const [nsReady, setNsReady] = useState(0);
  const pages = useMemo(
    () =>
      getSearchablePages().filter(
        (p) =>
          !EXCLUDED.test(p.path) &&
          checkAccessAll(p.handles, { permissions, segment, isMobile }) === 'ok',
      ),
    [permissions, segment, isMobile],
  );
  // Ichki sahifa nomlari feature namespace'larida (lazy) — qidiruv ochilganda yuklanadi.
  useEffect(() => {
    if (!enabled) return;
    const ns = [...new Set(pages.map((p) => p.title.split(':')[0]).filter(Boolean))] as string[];
    let alive = true;
    void loadNamespaces(ns).then(() => alive && setNsReady((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [enabled, pages]);
  return useMemo(() => {
    void nsReady;
    // Bir xil nomli ikki yo'l (masalan bir sahifa ikki bo'limda) — bittasi (birinchi, jadval tartibida).
    const seen = new Set<string>();
    return pages
      .filter((p) => i18n.exists(p.title))
      .map((p) => ({ path: p.path, label: t(p.title) }))
      .filter((p) => !seen.has(p.label) && seen.add(p.label));
  }, [pages, t, nsReady]);
}

export function useGlobalSearch(
  query: string,
  enabled: boolean,
): {
  options: SearchOption[];
  /** Mijozlar so'rovi birinchi marta kutilmoqda (natija hali yo'q). */
  loading: boolean;
  canSearchClients: boolean;
  /** Mijozlar ro'yxati oldingi so'zniki (yangisi kelmagan) — Enter uni standart ochmasin. */
  stale: boolean;
} {
  const { t } = useTranslation('shell');
  const segment = useSegment();
  const navItems = useNavItems();
  const canSearchClients = navItems.some((i) => i.path === CLIENTS_PATH);
  const pages = useAccessiblePages(enabled);
  const q = query.trim();
  const debounced = useDebouncedValue(q, SEARCH_DEBOUNCE_MS);
  // Telefon bo'lagi («+998 90 565») /clients qidiruvi kabi raqamga keltiriladi; ma'nosiz matn — so'rovsiz.
  const apiTerm = toApiSearch(debounced);
  const clientsEnabled =
    enabled && canSearchClients && apiTerm !== undefined && apiTerm.length >= SEARCH_MIN_CHARS;
  const clients = useQuery({
    queryKey: globalSearchKeys.clients(segment, apiTerm ?? ''),
    queryFn: ({ signal }) =>
      api.get<{ items: ClientHit[] }>(CLIENTS_PATH, {
        query: { q: apiTerm, limit: MAX_CLIENTS },
        signal,
      }),
    enabled: clientsEnabled,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    meta: { silent: true },
  });

  const options = useMemo<SearchOption[]>(() => {
    if (!q) return [];
    const needle = norm(q);
    const out: SearchOption[] = pages
      .filter((p) => norm(p.label).includes(needle))
      .slice(0, MAX_PAGES)
      .map((p) => ({ kind: 'page', id: `page:${p.path}`, path: p.path, label: p.label }));
    if (canSearchClients && q.length >= SEARCH_MIN_CHARS) {
      for (const c of clients.data?.items.slice(0, MAX_CLIENTS) ?? [])
        out.push({
          kind: 'client',
          id: `client:${c.id}`,
          path: `${CLIENTS_PATH}/${c.id}`,
          label: c.name,
          hint: c.primaryPhone,
        });
      out.push({
        kind: 'allClients',
        id: 'all-clients',
        path: `${CLIENTS_PATH}?q=${encodeURIComponent(q)}`,
        label: t('search.allClients', { q }),
      });
    }
    return out;
  }, [q, pages, canSearchClients, clients.data, t]);

  return {
    options,
    loading: clientsEnabled && clients.isPending,
    canSearchClients,
    stale: debounced !== q || clients.isPlaceholderData,
  };
}
